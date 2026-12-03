import type { Prisma } from '@prisma/client';
import type {
  IncidentDetail,
  IncidentHistoryItem,
  IncidentStatus,
  IncidentSummary,
  IncidentType,
} from '@aquagest/shared';

export const summaryInclude = {
  sector: { select: { name: true } },
  crew: { select: { name: true } },
  _count: { select: { photos: true } },
} satisfies Prisma.IncidenciaInclude;

export const detailInclude = {
  ...summaryInclude,
  photos: { orderBy: { createdAt: 'asc' as const } },
  statusHistory: {
    orderBy: { createdAt: 'asc' as const },
    include: { changedBy: { select: { firstName: true, lastName: true } } },
  },
  reporter: { select: { firstName: true, lastName: true, phone: true } },
} satisfies Prisma.IncidenciaInclude;

type SummaryRow = Prisma.IncidenciaGetPayload<{ include: typeof summaryInclude }>;
type DetailRow = Prisma.IncidenciaGetPayload<{ include: typeof detailInclude }>;

export const TYPE_LABELS: Record<IncidentType, string> = {
  FUGA: 'Fuga de agua',
  DESAGUE_COLAPSADO: 'Desagüe colapsado',
  AGUA_TURBIA: 'Agua turbia',
  SIN_AGUA: 'Sin agua',
  BAJA_PRESION: 'Baja presión',
  OTRO: 'Otro problema',
};

export function toSummary(row: SummaryRow): IncidentSummary {
  return {
    id: row.id,
    number: row.number,
    type: row.type,
    status: row.status,
    description: row.description,
    latitude: row.latitude,
    longitude: row.longitude,
    address: row.address,
    sectorId: row.sectorId,
    sectorName: row.sector?.name ?? null,
    crewId: row.crewId,
    crewName: row.crew?.name ?? null,
    photoCount: row._count.photos,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

/**
 * Detalle. Para el ciudadano se quitan los comentarios internos y los datos
 * de contacto; el personal ve todo.
 */
export function toDetail(row: DetailRow, asStaff: boolean): IncidentDetail {
  const history: IncidentHistoryItem[] = row.statusHistory
    .filter((h) => asStaff || !h.isInternal)
    .map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus as IncidentStatus | null,
      toStatus: h.toStatus as IncidentStatus,
      comment: h.comment,
      isInternal: h.isInternal,
      changedBy: asStaff && h.changedBy ? `${h.changedBy.firstName} ${h.changedBy.lastName}` : null,
      createdAt: h.createdAt.toISOString(),
    }));
  return {
    ...toSummary(row),
    photos: row.photos.map((p) => ({ id: p.id, mimeType: p.mimeType, sizeBytes: p.sizeBytes })),
    history,
    reporter:
      asStaff && row.reporter
        ? { name: `${row.reporter.firstName} ${row.reporter.lastName}`, phone: row.reporter.phone }
        : null,
  };
}
