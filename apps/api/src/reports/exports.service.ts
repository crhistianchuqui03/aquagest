import { ForbiddenException, Injectable } from '@nestjs/common';
import { EXPORT_MAX_ROWS, OPEN_CLAIM_STATUSES, type ExportType } from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta, RequestUser } from '../common/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { toCsv, type CsvColumn } from './csv';
import type { ResolvedRange } from './date-range';

export interface CsvExport {
  filename: string;
  csv: string;
  rows: number;
  /** true si había más de EXPORT_MAX_ROWS filas y se recortó. */
  truncated: boolean;
}

const num = (value: { toString(): string } | null) => (value === null ? null : Number(value));
const fullName = (u: { firstName: string; lastName: string } | null) =>
  u ? `${u.firstName} ${u.lastName}` : null;
const hoursBetween = (from: Date, to: Date | null) =>
  to ? Math.round(((to.getTime() - from.getTime()) / 3_600_000) * 10) / 10 : null;
const daysBetween = (from: Date, to: Date | null) =>
  to ? Math.round(((to.getTime() - from.getTime()) / 86_400_000) * 10) / 10 : null;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Reportes CSV para supervisión. Por la Ley 29733 (datos mínimos) no incluyen
 * DNI, teléfonos ni correos de los ciudadanos, y cada descarga queda auditada.
 */
@Injectable()
export class ExportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async export(
    type: ExportType,
    range: ResolvedRange,
    actor: RequestUser,
    meta: RequestMeta,
    now: Date = new Date(),
  ): Promise<CsvExport> {
    if (type === 'auditoria' && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Solo un administrador puede exportar la auditoría');
    }
    const { csv, count } = await this.build(type, range, now);
    const truncated = count > EXPORT_MAX_ROWS;
    const rows = Math.min(count, EXPORT_MAX_ROWS);
    await this.audit.log({
      userId: actor.id,
      action: 'EXPORTAR',
      entity: 'Reporte',
      entityId: type,
      after: { from: range.from, to: range.to, rows, truncated },
      meta,
    });
    return { filename: `aquagest-${type}-${range.from}_${range.to}.csv`, csv, rows, truncated };
  }

  private async build(type: ExportType, range: ResolvedRange, now: Date) {
    const where = { createdAt: { gte: range.start, lt: range.end } };
    const take = EXPORT_MAX_ROWS + 1;
    // Se pide una fila de más para saber si hubo recorte.
    const finish = <T>(columns: CsvColumn<T>[], rows: T[]) => ({
      csv: toCsv(columns, rows.slice(0, EXPORT_MAX_ROWS)),
      count: rows.length,
    });

    switch (type) {
      case 'incidencias': {
        const rows = await this.prisma.incidencia.findMany({
          where,
          include: { sector: { select: { name: true } }, crew: { select: { name: true } } },
          orderBy: { createdAt: 'asc' },
          take,
        });
        return finish<(typeof rows)[number]>(
          [
            { header: 'Número', value: (r) => r.number },
            { header: 'Fecha de reporte', value: (r) => r.createdAt },
            { header: 'Tipo', value: (r) => r.type },
            { header: 'Estado', value: (r) => r.status },
            { header: 'Sector', value: (r) => r.sector?.name },
            { header: 'Cuadrilla', value: (r) => r.crew?.name },
            { header: 'Dirección', value: (r) => r.address },
            { header: 'Latitud', value: (r) => r.latitude },
            { header: 'Longitud', value: (r) => r.longitude },
            { header: 'Descripción', value: (r) => r.description },
            { header: 'Fecha de resolución', value: (r) => r.resolvedAt },
            {
              header: 'Horas hasta resolver',
              value: (r) => hoursBetween(r.createdAt, r.resolvedAt),
            },
          ],
          rows,
        );
      }
      case 'reclamos': {
        const rows = await this.prisma.reclamo.findMany({
          where,
          include: {
            owner: { select: { firstName: true, lastName: true } },
            assignedTo: { select: { firstName: true, lastName: true } },
            supply: { select: { number: true } },
            sector: { select: { name: true } },
          },
          orderBy: { createdAt: 'asc' },
          take,
        });
        const isOpen = (s: string) => (OPEN_CLAIM_STATUSES as readonly string[]).includes(s);
        return finish<(typeof rows)[number]>(
          [
            { header: 'Código', value: (r) => r.code },
            { header: 'Fecha de presentación', value: (r) => r.createdAt },
            { header: 'Categoría', value: (r) => r.category },
            { header: 'Estado', value: (r) => r.status },
            { header: 'Asunto', value: (r) => r.subject },
            { header: 'Ciudadano', value: (r) => fullName(r.owner) },
            { header: 'Suministro', value: (r) => r.supply?.number },
            { header: 'Sector', value: (r) => r.sector?.name },
            { header: 'Responsable', value: (r) => fullName(r.assignedTo) },
            { header: 'Fecha límite', value: (r) => r.dueDate },
            { header: 'Vencido', value: (r) => isOpen(r.status) && r.dueDate < now },
            { header: 'Fecha de respuesta', value: (r) => r.respondedAt },
            {
              header: 'Respondido a tiempo',
              value: (r) => (r.respondedAt ? r.respondedAt <= r.dueDate : null),
            },
            {
              header: 'Días hasta responder',
              value: (r) => daysBetween(r.createdAt, r.respondedAt),
            },
          ],
          rows,
        );
      }
      case 'lecturas-anomalas': {
        const rows = await this.prisma.lecturaMedidor.findMany({
          where: { ...where, isAnomalous: true },
          include: {
            supply: {
              select: {
                number: true,
                sector: { select: { name: true } },
                owner: { select: { firstName: true, lastName: true } },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
          take,
        });
        return finish<(typeof rows)[number]>(
          [
            // Columna DATE: se lee tal cual, sin pasar por la zona horaria.
            { header: 'Fecha de lectura', value: (r) => dateOnly(r.readingDate) },
            { header: 'Suministro', value: (r) => r.supply.number },
            { header: 'Titular', value: (r) => fullName(r.supply.owner) },
            { header: 'Sector', value: (r) => r.supply.sector?.name },
            { header: 'Lectura (m³)', value: (r) => num(r.value) },
            { header: 'Consumo del periodo (m³)', value: (r) => num(r.consumption) },
            { header: 'Promedio mensual (m³)', value: (r) => num(r.averageConsumption) },
            { header: 'Desviación (%)', value: (r) => num(r.deviationPercent) },
            { header: 'Registrada', value: (r) => r.createdAt },
          ],
          rows,
        );
      }
      case 'auditoria': {
        const rows = await this.prisma.auditoria.findMany({
          where,
          include: {
            user: { select: { firstName: true, lastName: true, email: true, role: true } },
          },
          orderBy: { createdAt: 'asc' },
          take,
        });
        const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));
        return finish<(typeof rows)[number]>(
          [
            { header: 'Fecha', value: (r) => r.createdAt },
            { header: 'Usuario', value: (r) => fullName(r.user) },
            { header: 'Correo', value: (r) => r.user?.email },
            { header: 'Rol', value: (r) => r.user?.role.name },
            { header: 'Acción', value: (r) => r.action },
            { header: 'Entidad', value: (r) => r.entity },
            { header: 'Id', value: (r) => r.entityId },
            { header: 'IP', value: (r) => r.ip },
            { header: 'Antes', value: (r) => json(r.before) },
            { header: 'Después', value: (r) => json(r.after) },
          ],
          rows,
        );
      }
    }
  }
}
