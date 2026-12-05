import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuditLogEntry, Paginated, RoleName } from '@aquagest/shared';
import type { RequestMeta } from '../common/auth.types';
import { paginated, toSkipTake, type PaginationQueryDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

/** Campos que nunca deben quedar en los registros de auditoría. */
const SENSITIVE_KEYS = new Set(['passwordHash', 'password', 'tokenHash']);

export interface AuditEntry {
  userId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  meta?: RequestMeta;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Registra quién cambió qué y cuándo. Acepta un cliente de transacción para
   * que el registro sea atómico con el cambio auditado.
   */
  async log(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    await tx.auditoria.create({
      data: {
        userId: entry.userId,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        before: sanitize(entry.before),
        after: sanitize(entry.after),
        ip: entry.meta?.ip ?? null,
        userAgent: entry.meta?.userAgent ?? null,
      },
    });
  }

  /** Consulta paginada para el panel de administración (más recientes primero). */
  async list(
    filters: {
      entity?: string;
      action?: string;
      entityId?: string;
      user?: string;
      start: Date;
      end: Date;
    },
    page: PaginationQueryDto,
  ): Promise<Paginated<AuditLogEntry>> {
    const where: Prisma.AuditoriaWhereInput = {
      createdAt: { gte: filters.start, lt: filters.end },
      ...(filters.entity ? { entity: filters.entity } : {}),
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.entityId ? { entityId: filters.entityId } : {}),
      ...(filters.user
        ? {
            user: {
              OR: [
                { email: { contains: filters.user, mode: 'insensitive' } },
                { firstName: { contains: filters.user, mode: 'insensitive' } },
                { lastName: { contains: filters.user, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditoria.findMany({
        where,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(page),
      }),
      this.prisma.auditoria.count({ where }),
    ]);
    return paginated(
      rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        user: r.user
          ? {
              id: r.user.id,
              name: `${r.user.firstName} ${r.user.lastName}`,
              email: r.user.email,
              role: r.user.role.name as RoleName,
            }
          : null,
        before: (r.before as Record<string, unknown> | null) ?? null,
        after: (r.after as Record<string, unknown> | null) ?? null,
        ip: r.ip,
        userAgent: r.userAgent,
      })),
      total,
      page,
    );
  }

  /** Variante que nunca interrumpe el flujo principal (p. ej. registrar un login). */
  async logSafe(entry: AuditEntry): Promise<void> {
    try {
      await this.log(entry);
    } catch (error) {
      this.logger.error(`No se pudo registrar la auditoría ${entry.action}`, error as Error);
    }
  }
}

function sanitize(
  data: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (!data) return Prisma.DbNull;
  const clean = Object.fromEntries(
    Object.entries(data).filter(([key]) => !SENSITIVE_KEYS.has(key)),
  );
  // Ida y vuelta por JSON: convierte fechas a ISO y descarta undefined.
  return JSON.parse(JSON.stringify(clean)) as Prisma.InputJsonValue;
}
