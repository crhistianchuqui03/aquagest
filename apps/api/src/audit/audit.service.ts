import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { RequestMeta } from '../common/auth.types';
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
