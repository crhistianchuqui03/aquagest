import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IncidentStatus, Prisma, StatusEntity } from '@prisma/client';
import {
  canTransition,
  isStaffRole,
  OPEN_INCIDENT_STATUSES,
  type IncidentDetail,
  type IncidentMapPoint,
  type IncidentSummary,
  type Paginated,
} from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta, RequestUser } from '../common/auth.types';
import { paginated, toSkipTake, type PaginationQueryDto } from '../common/pagination';
import type { Env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { processPhoto, type ProcessedImage } from '../storage/images';
import { STORAGE_DRIVER, type StorageDriver } from '../storage/storage';
import type {
  ChangeStatusDto,
  CreateIncidentDto,
  ListIncidentsQueryDto,
  MapQueryDto,
} from './dto/incidents.dto';
import { detailInclude, summaryInclude, toDetail, toSummary, TYPE_LABELS } from './incident.mapper';

export const MAX_PHOTOS = 3;
const MAP_LIMIT = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Estados que exigen una cuadrilla asignada. */
const NEEDS_CREW: IncidentStatus[] = [IncidentStatus.ASIGNADA, IncidentStatus.EN_ATENCION];

/** Redondeo a 4 decimales (~11 m) para el mapa público. */
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

@Injectable()
export class IncidentsService {
  private readonly logger = new Logger(IncidentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
    @Inject(STORAGE_DRIVER) private readonly storage: StorageDriver,
  ) {}

  private get maxPhotoBytes(): number {
    return this.config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;
  }

  // ------------------------------- Crear ---------------------------------

  async create(
    dto: CreateIncidentDto,
    files: Express.Multer.File[],
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<{ incident: IncidentDetail; created: boolean }> {
    // Reenvío desde el dispositivo (p. ej. sin señal): devuelve el mismo reporte.
    if (dto.clientId) {
      const existing = await this.findByClientId(dto.clientId, actor);
      if (existing) return { incident: existing, created: false };
    }
    if (files.length > MAX_PHOTOS) {
      throw new BadRequestException(`Puedes adjuntar como máximo ${MAX_PHOTOS} fotos`);
    }

    // Se procesan todas las fotos antes de tocar la BD: si una falla, no se guarda nada.
    const photos: ProcessedImage[] = [];
    for (const file of files) photos.push(await processPhoto(file.buffer, this.maxPhotoBytes));

    const id = randomUUID();
    const stored = photos.map((photo) => ({
      ...photo,
      id: randomUUID(),
      key: `incidencias/${id}/${randomUUID()}.jpg`,
    }));
    await Promise.all(stored.map((p) => this.storage.put(p.key, p.buffer, p.mimeType)));

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.incidencia.create({
          data: {
            id,
            type: dto.type,
            description: dto.description,
            latitude: dto.latitude,
            longitude: dto.longitude,
            address: dto.address || null,
            clientId: dto.clientId ?? null,
            reporterId: actor.id,
            photos: {
              create: stored.map((p) => ({
                id: p.id,
                storageKey: p.key,
                mimeType: p.mimeType,
                sizeBytes: p.sizeBytes,
              })),
            },
            statusHistory: {
              create: {
                entityType: StatusEntity.INCIDENCIA,
                toStatus: IncidentStatus.REPORTADA,
                changedById: actor.id,
              },
            },
          },
        });
        await this.audit.log(
          {
            userId: actor.id,
            action: 'CREAR',
            entity: 'Incidencia',
            entityId: id,
            after: {
              type: dto.type,
              latitude: dto.latitude,
              longitude: dto.longitude,
              photos: stored.length,
            },
            meta,
          },
          tx,
        );
      });
    } catch (error) {
      // Sin registro en la BD, las fotos subidas quedarían huérfanas.
      await Promise.allSettled(stored.map((p) => this.storage.delete(p.key)));
      if (
        dto.clientId &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.findByClientId(dto.clientId, actor);
        if (existing) return { incident: existing, created: false };
      }
      throw error;
    }

    return { incident: await this.detail(id, actor), created: true };
  }

  private async findByClientId(
    clientId: string,
    actor: RequestUser,
  ): Promise<IncidentDetail | null> {
    const existing = await this.prisma.incidencia.findUnique({
      where: { clientId },
      select: { id: true, reporterId: true },
    });
    if (!existing) return null;
    if (existing.reporterId !== actor.id) {
      throw new ConflictException('El identificador de envío ya fue usado');
    }
    return this.detail(existing.id, actor);
  }

  // ------------------------------- Consultar -----------------------------

  /** Mapa público: ubicación aproximada, tipo y estado; nunca fotos ni datos personales. */
  async map(query: MapQueryDto): Promise<IncidentMapPoint[]> {
    const open = query.open ?? true;
    const since = new Date(Date.now() - (query.days ?? 90) * DAY_MS);
    const rows = await this.prisma.incidencia.findMany({
      where: {
        createdAt: { gte: since },
        status: open ? { in: [...OPEN_INCIDENT_STATUSES] } : IncidentStatus.RESUELTA,
        ...(query.type ? { type: query.type } : {}),
      },
      select: {
        id: true,
        number: true,
        type: true,
        status: true,
        latitude: true,
        longitude: true,
        createdAt: true,
        sector: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: MAP_LIMIT,
    });
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      type: r.type,
      status: r.status,
      latitude: round4(r.latitude),
      longitude: round4(r.longitude),
      sectorName: r.sector?.name ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async listMine(userId: string, query: PaginationQueryDto): Promise<Paginated<IncidentSummary>> {
    const where: Prisma.IncidenciaWhereInput = { reporterId: userId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.incidencia.findMany({
        where,
        include: summaryInclude,
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.incidencia.count({ where }),
    ]);
    return paginated(rows.map(toSummary), total, query);
  }

  async list(query: ListIncidentsQueryDto): Promise<Paginated<IncidentSummary>> {
    const numeric = query.search && /^\d+$/.test(query.search) ? Number(query.search) : null;
    const where: Prisma.IncidenciaWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.open && !query.status ? { status: { in: [...OPEN_INCIDENT_STATUSES] } } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.sectorId ? { sectorId: query.sectorId } : {}),
      ...(query.crewId ? { crewId: query.crewId } : {}),
      ...(query.search
        ? {
            OR: [
              ...(numeric !== null ? [{ number: numeric }] : []),
              { address: { contains: query.search, mode: 'insensitive' as const } },
              { description: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.incidencia.findMany({
        where,
        include: summaryInclude,
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.incidencia.count({ where }),
    ]);
    return paginated(rows.map(toSummary), total, query);
  }

  /** El ciudadano solo ve sus propios reportes (404 si no es suyo, para no revelar que existe). */
  async detail(id: string, actor: RequestUser): Promise<IncidentDetail> {
    const row = await this.prisma.incidencia.findUnique({ where: { id }, include: detailInclude });
    const staff = isStaffRole(actor.role);
    if (!row || (!staff && row.reporterId !== actor.id)) {
      throw new NotFoundException('Reporte no encontrado');
    }
    return toDetail(row, staff);
  }

  async photo(
    id: string,
    photoId: string,
    actor: RequestUser,
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const photo = await this.prisma.fotoIncidencia.findFirst({
      where: { id: photoId, incidentId: id },
      include: { incident: { select: { reporterId: true } } },
    });
    if (!photo || (!isStaffRole(actor.role) && photo.incident.reporterId !== actor.id)) {
      throw new NotFoundException('Foto no encontrada');
    }
    return { buffer: await this.storage.get(photo.storageKey), mimeType: photo.mimeType };
  }

  // ------------------------------- Gestionar -----------------------------

  async changeStatus(
    id: string,
    dto: ChangeStatusDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<IncidentDetail> {
    const current = await this.prisma.incidencia.findUnique({
      where: { id },
      include: { crew: { select: { name: true } } },
    });
    if (!current) throw new NotFoundException('Reporte no encontrado');
    if (!canTransition(current.status, dto.status)) {
      throw new ConflictException(`No se puede pasar de ${current.status} a ${dto.status}`);
    }
    if (dto.status === IncidentStatus.DESCARTADA && !dto.comment) {
      throw new BadRequestException('Indica el motivo para descartar: el ciudadano lo verá');
    }
    if (NEEDS_CREW.includes(dto.status) && !current.crewId) {
      throw new BadRequestException('Primero asigna una cuadrilla');
    }

    const history = await this.prisma.$transaction(async (tx) => {
      await tx.incidencia.update({
        where: { id },
        data: {
          status: dto.status,
          resolvedAt: dto.status === IncidentStatus.RESUELTA ? new Date() : null,
        },
      });
      const entry = await tx.historialEstado.create({
        data: {
          entityType: StatusEntity.INCIDENCIA,
          incidentId: id,
          fromStatus: current.status,
          toStatus: dto.status,
          comment: dto.comment ?? null,
          changedById: actor.id,
        },
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'CAMBIAR_ESTADO',
          entity: 'Incidencia',
          entityId: id,
          before: { status: current.status },
          after: { status: dto.status, comment: dto.comment ?? null },
          meta,
        },
        tx,
      );
      return entry;
    });

    this.notifyReporter(current, dto.status, history.id, {
      crewName: current.crew?.name ?? null,
      reason: dto.comment ?? null,
    });
    return this.detail(id, actor);
  }

  async assignCrew(
    id: string,
    crewId: string | null,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<IncidentDetail> {
    const current = await this.prisma.incidencia.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Reporte no encontrado');
    if (
      current.status === IncidentStatus.RESUELTA ||
      current.status === IncidentStatus.DESCARTADA
    ) {
      throw new ConflictException('El reporte está cerrado: reábrelo antes de asignarlo');
    }
    const crew = crewId
      ? await this.prisma.cuadrilla.findFirst({ where: { id: crewId, isActive: true } })
      : null;
    if (crewId && !crew) throw new BadRequestException('La cuadrilla no existe o está inactiva');
    if (!crewId && current.status === IncidentStatus.EN_ATENCION) {
      throw new ConflictException('Una cuadrilla lo está atendiendo: cambia primero el estado');
    }

    // Asignar pasa el reporte a ASIGNADA; quitar la cuadrilla lo devuelve a revisión.
    const nextStatus: IncidentStatus | null =
      crew &&
      (current.status === IncidentStatus.REPORTADA || current.status === IncidentStatus.EN_REVISION)
        ? IncidentStatus.ASIGNADA
        : !crew && current.status === IncidentStatus.ASIGNADA
          ? IncidentStatus.EN_REVISION
          : null;

    const history = await this.prisma.$transaction(async (tx) => {
      await tx.incidencia.update({
        where: { id },
        data: { crewId: crew?.id ?? null, ...(nextStatus ? { status: nextStatus } : {}) },
      });
      const entry = await tx.historialEstado.create({
        data: {
          entityType: StatusEntity.INCIDENCIA,
          incidentId: id,
          fromStatus: current.status,
          toStatus: nextStatus ?? current.status,
          comment: crew ? `Asignada a ${crew.name}` : 'Sin cuadrilla asignada',
          isInternal: nextStatus === null,
          changedById: actor.id,
        },
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'ASIGNAR_CUADRILLA',
          entity: 'Incidencia',
          entityId: id,
          before: { crewId: current.crewId, status: current.status },
          after: { crewId: crew?.id ?? null, status: nextStatus ?? current.status },
          meta,
        },
        tx,
      );
      return entry;
    });

    if (nextStatus) {
      this.notifyReporter(current, nextStatus, history.id, {
        crewName: crew?.name ?? null,
        reason: null,
      });
    }
    return this.detail(id, actor);
  }

  async addComment(id: string, text: string, actor: RequestUser): Promise<IncidentDetail> {
    const current = await this.prisma.incidencia.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!current) throw new NotFoundException('Reporte no encontrado');
    await this.prisma.historialEstado.create({
      data: {
        entityType: StatusEntity.INCIDENCIA,
        incidentId: id,
        toStatus: current.status,
        comment: text,
        isInternal: true,
        changedById: actor.id,
      },
    });
    return this.detail(id, actor);
  }

  /** Avisa al ciudadano que reportó (app + push). No bloquea la respuesta. */
  private notifyReporter(
    incident: {
      id: string;
      number: number;
      type: keyof typeof TYPE_LABELS;
      reporterId: string | null;
    },
    status: IncidentStatus,
    historyId: string,
    extra: { crewName: string | null; reason: string | null },
  ): void {
    if (!incident.reporterId) return;
    const subject = `Tu reporte N.º ${incident.number} (${TYPE_LABELS[incident.type].toLowerCase()})`;
    const bodies: Record<IncidentStatus, string> = {
      REPORTADA: `${subject} fue recibido.`,
      EN_REVISION: `${subject} está en revisión.`,
      ASIGNADA: `${subject} fue asignado a ${extra.crewName ?? 'una cuadrilla'}.`,
      EN_ATENCION: `Una cuadrilla está atendiendo ${subject.charAt(0).toLowerCase()}${subject.slice(1)}.`,
      RESUELTA: `${subject} fue resuelto. ¡Gracias por avisar!`,
      DESCARTADA: `${subject} fue descartado${extra.reason ? `: ${extra.reason}` : '.'}`,
    };
    const reporterId = incident.reporterId;
    void this.prisma.usuario
      .findUnique({ where: { id: reporterId }, select: { id: true, phone: true } })
      .then((user) =>
        user
          ? this.notifications.sendToUsers(
              [user],
              {
                title: 'Actualización de tu reporte',
                body: bodies[status],
                url: `/app/mis-reportes/${incident.id}`,
              },
              { dedupeKey: `incident:${incident.id}:history:${historyId}` },
            )
          : null,
      )
      .catch((error: unknown) =>
        this.logger.error(`No se pudo avisar el cambio del reporte ${incident.id}`, error as Error),
      );
  }
}
