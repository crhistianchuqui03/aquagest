import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel, NotificationStatus, OutageStatus, Prisma } from '@prisma/client';
import type { Outage, Paginated } from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta, RequestUser } from '../common/auth.types';
import { paginated, toSkipTake } from '../common/pagination';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CancelOutageDto,
  CreateOutageDto,
  ListOutagesQueryDto,
  UpdateOutageDto,
} from './dto/outages.dto';
import { OutageNotifier } from './outage-notifier.service';
import { validateOutageWindow } from './outage-rules';

const withSector = { sector: { select: { name: true } } } satisfies Prisma.CorteProgramadoInclude;
type OutageRow = Prisma.CorteProgramadoGetPayload<{ include: typeof withSector }>;

export interface DeliveryStats {
  recipients: number;
  byChannel: Partial<Record<NotificationChannel, Partial<Record<NotificationStatus, number>>>>;
}

@Injectable()
export class OutagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: OutageNotifier,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get noticeHours(): number {
    return this.config.get('OUTAGE_NOTICE_HOURS', { infer: true });
  }

  async list(query: ListOutagesQueryDto): Promise<Paginated<Outage>> {
    const now = new Date();
    const where: Prisma.CorteProgramadoWhereInput = {
      ...(query.sectorId ? { sectorId: query.sectorId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.upcoming
        ? { status: { in: [OutageStatus.PROGRAMADO, OutageStatus.EN_CURSO] }, endsAt: { gte: now } }
        : {}),
      ...(query.from || query.to
        ? {
            startsAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.corteProgramado.findMany({
        where,
        include: withSector,
        orderBy: { startsAt: query.upcoming ? 'asc' : 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.corteProgramado.count({ where }),
    ]);
    return paginated(rows.map(toOutage), total, query);
  }

  async get(id: string): Promise<Outage> {
    return toOutage(await this.findOrThrow(id));
  }

  async create(dto: CreateOutageDto, actor: RequestUser, meta: RequestMeta): Promise<Outage> {
    const sector = await this.prisma.sector.findFirst({
      where: { id: dto.sectorId, isActive: true },
      select: { id: true },
    });
    if (!sector) throw new BadRequestException('El sector no existe o está desactivado');

    const window = {
      startsAt: new Date(dto.startsAt),
      endsAt: new Date(dto.endsAt),
      isEmergency: dto.isEmergency ?? false,
    };
    const error = validateOutageWindow(window, new Date(), this.noticeHours);
    if (error) throw new BadRequestException(error);

    const outage = await this.prisma.$transaction(async (tx) => {
      const created = await tx.corteProgramado.create({
        data: { ...window, sectorId: dto.sectorId, reason: dto.reason, createdById: actor.id },
        include: withSector,
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'CREAR',
          entity: 'CorteProgramado',
          entityId: created.id,
          after: { ...toOutage(created) },
          meta,
        },
        tx,
      );
      return created;
    });

    this.notifier.dispatchInBackground(outage.id, 'SCHEDULED');
    return toOutage(outage);
  }

  async update(
    id: string,
    dto: UpdateOutageDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<Outage> {
    const current = await this.findOrThrow(id);
    if (current.status !== OutageStatus.PROGRAMADO && current.status !== OutageStatus.EN_CURSO) {
      throw new ConflictException('Solo se pueden modificar cortes programados o en curso');
    }
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : current.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : current.endsAt;
    const startChanged = startsAt.getTime() !== current.startsAt.getTime();
    const windowChanged = startChanged || endsAt.getTime() !== current.endsAt.getTime();

    if (startChanged && current.status === OutageStatus.EN_CURSO) {
      throw new ConflictException('El corte ya empezó: solo se puede cambiar la hora de fin');
    }
    const error = validateOutageWindow(
      { startsAt, endsAt, isEmergency: current.isEmergency },
      new Date(),
      this.noticeHours,
      { checkNotice: startChanged },
    );
    if (error) throw new BadRequestException(error);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.corteProgramado.update({
        where: { id },
        data: {
          startsAt,
          endsAt,
          ...(dto.reason ? { reason: dto.reason } : {}),
          ...(windowChanged ? { notifiedAt: null } : {}),
        },
        include: withSector,
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'ACTUALIZAR',
          entity: 'CorteProgramado',
          entityId: id,
          before: { ...toOutage(current) },
          after: { ...toOutage(row) },
          meta,
        },
        tx,
      );
      return row;
    });

    if (windowChanged) this.notifier.dispatchInBackground(id, 'RESCHEDULED');
    return toOutage(updated);
  }

  async cancel(
    id: string,
    dto: CancelOutageDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<Outage> {
    const current = await this.findOrThrow(id);
    if (current.status !== OutageStatus.PROGRAMADO && current.status !== OutageStatus.EN_CURSO) {
      throw new ConflictException('Este corte ya no se puede cancelar');
    }
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const row = await tx.corteProgramado.update({
        where: { id },
        data: { status: OutageStatus.CANCELADO, cancelReason: dto.reason },
        include: withSector,
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'CANCELAR',
          entity: 'CorteProgramado',
          entityId: id,
          before: { ...toOutage(current) },
          after: { ...toOutage(row) },
          meta,
        },
        tx,
      );
      return row;
    });

    // Solo se avisa la cancelación a quienes ya habían recibido el anuncio.
    if (current.notifiedAt) this.notifier.dispatchInBackground(id, 'CANCELLED');
    return toOutage(cancelled);
  }

  /** Cuántos avisos se enviaron por canal y estado (para el panel). */
  async deliveryStats(id: string): Promise<DeliveryStats> {
    await this.findOrThrow(id);
    const groups = await this.prisma.notificacion.groupBy({
      by: ['channel', 'status'],
      where: { outageId: id },
      _count: { _all: true },
    });
    const recipients = await this.prisma.notificacion.findMany({
      where: { outageId: id, channel: NotificationChannel.IN_APP },
      select: { userId: true },
      distinct: ['userId'],
    });
    const byChannel: DeliveryStats['byChannel'] = {};
    for (const g of groups) {
      (byChannel[g.channel] ??= {})[g.status] = g._count._all;
    }
    return { recipients: recipients.length, byChannel };
  }

  private async findOrThrow(id: string): Promise<OutageRow> {
    const outage = await this.prisma.corteProgramado.findUnique({
      where: { id },
      include: withSector,
    });
    if (!outage) throw new NotFoundException('Corte no encontrado');
    return outage;
  }
}

export function toOutage(row: OutageRow): Outage {
  return {
    id: row.id,
    sectorId: row.sectorId,
    sectorName: row.sector.name,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    reason: row.reason,
    status: row.status,
    isEmergency: row.isEmergency,
    cancelReason: row.cancelReason,
    notifiedAt: row.notifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
