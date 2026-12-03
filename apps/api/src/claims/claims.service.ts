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
import { ClaimStatus, Prisma, RoleName, StatusEntity } from '@prisma/client';
import {
  addBusinessDays,
  CLAIM_STATUS_FLOW,
  formatClaimCode,
  isClaimOpen,
  isStaffRole,
  limaParts,
  OPEN_CLAIM_STATUSES,
  PERU_HOLIDAYS,
  STAFF_ROLES,
  type ClaimDetail,
  type ClaimSummary,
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
import { detailInclude, summaryInclude, toClaimDetail, toClaimSummary } from './claim.mapper';
import type {
  AdvanceClaimDto,
  CreateClaimDto,
  ListClaimsQueryDto,
  RespondClaimDto,
} from './dto/claims.dto';

export const MAX_ATTACHMENTS = 2;

const STATUS_LABELS: Record<ClaimStatus, string> = {
  RECIBIDO: 'recibido',
  EN_REVISION: 'en revisión',
  EN_ATENCION: 'en atención',
  RESUELTO: 'resuelto',
  RECHAZADO: 'rechazado',
};

@Injectable()
export class ClaimsService {
  private readonly logger = new Logger(ClaimsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
    @Inject(STORAGE_DRIVER) private readonly storage: StorageDriver,
  ) {}

  /** Feriados nacionales + los regionales configurados. */
  get holidays(): readonly string[] {
    return [...PERU_HOLIDAYS, ...this.config.get('CLAIM_EXTRA_HOLIDAYS', { infer: true })];
  }

  private get responseDays(): number {
    return this.config.get('CLAIM_RESPONSE_BUSINESS_DAYS', { infer: true });
  }

  // ------------------------------- Crear ---------------------------------

  async create(
    dto: CreateClaimDto,
    files: Express.Multer.File[],
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<ClaimDetail> {
    if (files.length > MAX_ATTACHMENTS) {
      throw new BadRequestException(`Puedes adjuntar como máximo ${MAX_ATTACHMENTS} fotos`);
    }
    const supply = dto.supplyId
      ? await this.prisma.suministro.findFirst({ where: { id: dto.supplyId, ownerId: actor.id } })
      : null;
    if (dto.supplyId && !supply)
      throw new BadRequestException('Ese suministro no está asociado a tu cuenta');
    const owner = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: actor.id },
      select: { sectorId: true },
    });

    const maxBytes = this.config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;
    const images: ProcessedImage[] = [];
    for (const file of files) images.push(await processPhoto(file.buffer, maxBytes));

    const id = randomUUID();
    const stored = images.map((img) => ({ ...img, key: `reclamos/${id}/${randomUUID()}.jpg` }));
    await Promise.all(stored.map((s) => this.storage.put(s.key, s.buffer, s.mimeType)));

    const now = new Date();
    try {
      await this.prisma.$transaction(async (tx) => {
        // El código sale del correlativo que asigna la BD: único aunque lleguen varios a la vez.
        const draft = await tx.reclamo.create({
          data: {
            id,
            code: `TMP-${id.slice(0, 16)}`,
            category: dto.category,
            subject: dto.subject,
            description: dto.description,
            ownerId: actor.id,
            supplyId: supply?.id ?? null,
            sectorId: supply?.sectorId ?? owner.sectorId ?? null,
            dueDate: addBusinessDays(now, this.responseDays, this.holidays),
            attachments: {
              create: stored.map((s) => ({
                storageKey: s.key,
                mimeType: s.mimeType,
                sizeBytes: s.sizeBytes,
              })),
            },
            statusHistory: {
              create: {
                entityType: StatusEntity.RECLAMO,
                toStatus: ClaimStatus.RECIBIDO,
                changedById: actor.id,
              },
            },
          },
          select: { sequence: true },
        });
        const year = Number(limaParts(now).dateKey.slice(0, 4));
        const code = formatClaimCode(year, draft.sequence);
        await tx.reclamo.update({ where: { id }, data: { code } });
        await this.audit.log(
          {
            userId: actor.id,
            action: 'CREAR',
            entity: 'Reclamo',
            entityId: id,
            after: { code, category: dto.category, attachments: stored.length },
            meta,
          },
          tx,
        );
      });
    } catch (error) {
      await Promise.allSettled(stored.map((s) => this.storage.delete(s.key)));
      throw error;
    }
    return this.detail(id, actor);
  }

  // ------------------------------- Consultar -----------------------------

  async listMine(userId: string, query: PaginationQueryDto): Promise<Paginated<ClaimSummary>> {
    const where: Prisma.ReclamoWhereInput = { ownerId: userId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.reclamo.findMany({
        where,
        include: summaryInclude,
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.reclamo.count({ where }),
    ]);
    return paginated(
      rows.map((r) => toClaimSummary(r, false, this.holidays)),
      total,
      query,
    );
  }

  async list(query: ListClaimsQueryDto, actor: RequestUser): Promise<Paginated<ClaimSummary>> {
    const now = new Date();
    const inProgress = { in: [...OPEN_CLAIM_STATUSES] };
    const where: Prisma.ReclamoWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.open && !query.status ? { status: inProgress } : {}),
      ...(query.overdue ? { status: inProgress, dueDate: { lt: now } } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.mine ? { assignedToId: actor.id } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' as const } },
              { subject: { contains: query.search, mode: 'insensitive' as const } },
              { owner: { dni: { startsWith: query.search } } },
            ],
          }
        : {}),
    };
    // En trámite: primero los que vencen antes. Cerrados: los más recientes.
    const byDeadline = query.open || query.overdue || (query.status && isClaimOpen(query.status));
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.reclamo.findMany({
        where,
        include: summaryInclude,
        orderBy: byDeadline ? { dueDate: 'asc' } : { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.reclamo.count({ where }),
    ]);
    return paginated(
      rows.map((r) => toClaimSummary(r, true, this.holidays, now)),
      total,
      query,
    );
  }

  /** El ciudadano solo ve los suyos (404 si no, para no revelar que existe). */
  async detail(id: string, actor: RequestUser): Promise<ClaimDetail> {
    const row = await this.prisma.reclamo.findUnique({ where: { id }, include: detailInclude });
    const staff = isStaffRole(actor.role);
    if (!row || (!staff && row.ownerId !== actor.id))
      throw new NotFoundException('Reclamo no encontrado');
    return toClaimDetail(row, staff, this.holidays);
  }

  async attachment(id: string, attachmentId: string, actor: RequestUser) {
    const att = await this.prisma.adjuntoReclamo.findFirst({
      where: { id: attachmentId, claimId: id },
      include: { claim: { select: { ownerId: true } } },
    });
    if (!att || (!isStaffRole(actor.role) && att.claim.ownerId !== actor.id)) {
      throw new NotFoundException('Adjunto no encontrado');
    }
    return { buffer: await this.storage.get(att.storageKey), mimeType: att.mimeType };
  }

  // ------------------------------- Gestionar -----------------------------

  async advance(
    id: string,
    dto: AdvanceClaimDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<ClaimDetail> {
    const current = await this.findOrThrow(id);
    if (!CLAIM_STATUS_FLOW[current.status].includes(dto.status)) {
      throw new ConflictException(`No se puede pasar de ${current.status} a ${dto.status}`);
    }
    const history = await this.prisma.$transaction(async (tx) => {
      await tx.reclamo.update({ where: { id }, data: { status: dto.status } });
      const entry = await tx.historialEstado.create({
        data: {
          entityType: StatusEntity.RECLAMO,
          claimId: id,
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
          entity: 'Reclamo',
          entityId: id,
          before: { status: current.status },
          after: { status: dto.status },
          meta,
        },
        tx,
      );
      return entry;
    });
    this.notifyOwner(
      current,
      history.id,
      `Tu reclamo ${current.code} está ${STATUS_LABELS[dto.status]}.`,
    );
    return this.detail(id, actor);
  }

  /** Respuesta formal: cierra el reclamo como resuelto o rechazado. */
  async respond(
    id: string,
    dto: RespondClaimDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<ClaimDetail> {
    const current = await this.findOrThrow(id);
    if (!isClaimOpen(current.status)) throw new ConflictException('El reclamo ya está cerrado');
    const now = new Date();
    const history = await this.prisma.$transaction(async (tx) => {
      await tx.reclamo.update({
        where: { id },
        data: { status: dto.decision, response: dto.response, respondedAt: now, closedAt: now },
      });
      const entry = await tx.historialEstado.create({
        data: {
          entityType: StatusEntity.RECLAMO,
          claimId: id,
          fromStatus: current.status,
          toStatus: dto.decision,
          comment: 'Respuesta formal enviada',
          changedById: actor.id,
        },
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'RESPONDER',
          entity: 'Reclamo',
          entityId: id,
          before: { status: current.status },
          after: { status: dto.decision, response: dto.response, onTime: now <= current.dueDate },
          meta,
        },
        tx,
      );
      return entry;
    });
    const verb = dto.decision === ClaimStatus.RESUELTO ? 'fue resuelto' : 'fue rechazado';
    this.notifyOwner(
      current,
      history.id,
      `Tu reclamo ${current.code} ${verb}. Revisa la respuesta de SEDA.`,
    );
    return this.detail(id, actor);
  }

  async assign(
    id: string,
    userId: string | null,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<ClaimDetail> {
    const current = await this.findOrThrow(id);
    if (!isClaimOpen(current.status)) throw new ConflictException('El reclamo ya está cerrado');
    const assignee = userId
      ? await this.prisma.usuario.findFirst({
          where: {
            id: userId,
            isActive: true,
            role: { name: { in: [...STAFF_ROLES] as RoleName[] } },
          },
          select: { id: true, firstName: true, lastName: true, phone: true },
        })
      : null;
    if (userId && !assignee)
      throw new BadRequestException('El responsable debe ser personal activo de SEDA');

    await this.prisma.$transaction(async (tx) => {
      await tx.reclamo.update({ where: { id }, data: { assignedToId: assignee?.id ?? null } });
      await tx.historialEstado.create({
        data: {
          entityType: StatusEntity.RECLAMO,
          claimId: id,
          toStatus: current.status,
          comment: assignee
            ? `Asignado a ${assignee.firstName} ${assignee.lastName}`
            : 'Sin responsable',
          isInternal: true,
          changedById: actor.id,
        },
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'ASIGNAR',
          entity: 'Reclamo',
          entityId: id,
          before: { assignedToId: current.assignedToId },
          after: { assignedToId: assignee?.id ?? null },
          meta,
        },
        tx,
      );
    });

    if (assignee && assignee.id !== actor.id) {
      void this.notifications
        .sendToUsers(
          [assignee],
          {
            title: 'Reclamo asignado',
            body: `Se te asignó el reclamo ${current.code}: ${current.subject}`,
            url: '/panel/reclamos',
          },
          { dedupeKey: `claim:${id}:assigned:${assignee.id}:${Date.now()}` },
        )
        .catch((e: unknown) => this.logger.error('No se pudo avisar la asignación', e as Error));
    }
    return this.detail(id, actor);
  }

  async addComment(id: string, text: string, actor: RequestUser): Promise<ClaimDetail> {
    const current = await this.findOrThrow(id);
    await this.prisma.historialEstado.create({
      data: {
        entityType: StatusEntity.RECLAMO,
        claimId: id,
        toStatus: current.status,
        comment: text,
        isInternal: true,
        changedById: actor.id,
      },
    });
    return this.detail(id, actor);
  }

  private async findOrThrow(id: string) {
    const claim = await this.prisma.reclamo.findUnique({ where: { id } });
    if (!claim) throw new NotFoundException('Reclamo no encontrado');
    return claim;
  }

  private notifyOwner(
    claim: { id: string; ownerId: string },
    historyId: string,
    body: string,
  ): void {
    void this.prisma.usuario
      .findUnique({ where: { id: claim.ownerId }, select: { id: true, phone: true } })
      .then((user) =>
        user
          ? this.notifications.sendToUsers(
              [user],
              { title: 'Actualización de tu reclamo', body, url: `/app/reclamos/${claim.id}` },
              { dedupeKey: `claim:${claim.id}:history:${historyId}` },
            )
          : null,
      )
      .catch((e: unknown) =>
        this.logger.error(`No se pudo avisar el reclamo ${claim.id}`, e as Error),
      );
  }
}
