import { Injectable } from '@nestjs/common';
import {
  CLAIM_STATUSES,
  INCIDENT_TYPES,
  OPEN_CLAIM_STATUSES,
  OPEN_INCIDENT_STATUSES,
  type ClaimStatus,
  type DashboardSummary,
  type IncidentType,
} from '@aquagest/shared';
import { PrismaService } from '../prisma/prisma.service';
import type { ResolvedRange } from './date-range';

const round1 = (n: number) => Math.round(n * 10) / 10;
const zeroes = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

interface ResolutionRow {
  count: number;
  hours: number | null;
}
interface ResponseRow {
  count: number;
  hours: number | null;
  onTime: number;
}

/**
 * Indicadores del panel. Lo "abierto" es una foto de hoy; lo demás se cuenta
 * en el periodo elegido (fechas de Lima).
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(range: ResolvedRange, now: Date = new Date()): Promise<DashboardSummary> {
    const inRange = { gte: range.start, lt: range.end };
    const openIncident = { status: { in: [...OPEN_INCIDENT_STATUSES] } };
    const openClaim = { status: { in: [...OPEN_CLAIM_STATUSES] } };

    const [
      openByType,
      unassigned,
      reported,
      [resolution],
      openClaimsByStatus,
      closedClaimsByStatus,
      overdue,
      filed,
      [response],
      anomalous,
      sectors,
      incidentsBySector,
      openIncidentsBySector,
      openClaimsBySector,
    ] = await Promise.all([
      this.prisma.incidencia.groupBy({ by: ['type'], where: openIncident, _count: { _all: true } }),
      this.prisma.incidencia.count({ where: { ...openIncident, crewId: null } }),
      this.prisma.incidencia.count({ where: { createdAt: inRange } }),
      this.prisma.$queryRaw<ResolutionRow[]>`
        SELECT count(*)::int AS "count",
               (avg(extract(epoch FROM resolved_at - created_at)) / 3600)::float8 AS "hours"
        FROM incidencias
        WHERE status = 'RESUELTA' AND resolved_at >= ${range.start} AND resolved_at < ${range.end}`,
      this.prisma.reclamo.groupBy({ by: ['status'], where: openClaim, _count: { _all: true } }),
      this.prisma.reclamo.groupBy({
        by: ['status'],
        where: { status: { in: ['RESUELTO', 'RECHAZADO'] }, closedAt: inRange },
        _count: { _all: true },
      }),
      this.prisma.reclamo.count({ where: { ...openClaim, dueDate: { lt: now } } }),
      this.prisma.reclamo.count({ where: { createdAt: inRange } }),
      this.prisma.$queryRaw<ResponseRow[]>`
        SELECT count(*)::int AS "count",
               (avg(extract(epoch FROM responded_at - created_at)) / 3600)::float8 AS "hours",
               (count(*) FILTER (WHERE responded_at <= due_date))::int AS "onTime"
        FROM reclamos
        WHERE responded_at >= ${range.start} AND responded_at < ${range.end}`,
      this.prisma.lecturaMedidor.count({ where: { isAnomalous: true, createdAt: inRange } }),
      this.prisma.sector.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.incidencia.groupBy({
        by: ['sectorId'],
        where: { createdAt: inRange },
        _count: { _all: true },
      }),
      this.prisma.incidencia.groupBy({
        by: ['sectorId'],
        where: openIncident,
        _count: { _all: true },
      }),
      this.prisma.reclamo.groupBy({ by: ['sectorId'], where: openClaim, _count: { _all: true } }),
    ]);

    const byType = zeroes(INCIDENT_TYPES);
    for (const row of openByType) byType[row.type as IncidentType] = row._count._all;
    const byStatus = zeroes(CLAIM_STATUSES);
    for (const row of [...openClaimsByStatus, ...closedClaimsByStatus]) {
      byStatus[row.status as ClaimStatus] = row._count._all;
    }
    const countBySector = (rows: { sectorId: string | null; _count: { _all: number } }[]) =>
      new Map(rows.map((r) => [r.sectorId, r._count._all]));
    const reportedMap = countBySector(incidentsBySector);
    const openIncMap = countBySector(openIncidentsBySector);
    const openClaimMap = countBySector(openClaimsBySector);

    const responses = response?.count ?? 0;
    return {
      from: range.from,
      to: range.to,
      generatedAt: now.toISOString(),
      incidents: {
        open: Object.values(byType).reduce((a, b) => a + b, 0),
        openByType: byType,
        reported,
        resolved: resolution?.count ?? 0,
        avgResolutionHours: resolution?.hours == null ? null : round1(resolution.hours),
        unassigned,
      },
      claims: {
        byStatus,
        open: OPEN_CLAIM_STATUSES.reduce((sum, s) => sum + byStatus[s], 0),
        overdue,
        filed,
        avgResponseHours: response?.hours == null ? null : round1(response.hours),
        onTimePercent: responses ? Math.round((response.onTime / responses) * 100) : null,
      },
      readings: { anomalous },
      sectors: sectors
        .map((s) => ({
          sectorId: s.id,
          name: s.name,
          incidents: reportedMap.get(s.id) ?? 0,
          openIncidents: openIncMap.get(s.id) ?? 0,
          openClaims: openClaimMap.get(s.id) ?? 0,
        }))
        .sort((a, b) => b.incidents - a.incidents || a.name.localeCompare(b.name, 'es')),
      incidentsWithoutSector: reportedMap.get(null) ?? 0,
    };
  }
}
