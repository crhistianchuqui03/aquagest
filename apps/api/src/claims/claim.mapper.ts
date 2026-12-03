import type { Prisma } from '@prisma/client';
import {
  businessDaysLeft,
  isClaimOpen,
  type ClaimDetail,
  type ClaimStatus,
  type ClaimSummary,
} from '@aquagest/shared';

export const summaryInclude = {
  supply: { select: { number: true } },
  assignedTo: { select: { firstName: true, lastName: true } },
  owner: { select: { firstName: true, lastName: true } },
} satisfies Prisma.ReclamoInclude;

export const detailInclude = {
  ...summaryInclude,
  owner: { select: { firstName: true, lastName: true, dni: true, phone: true, email: true } },
  sector: { select: { name: true } },
  attachments: { orderBy: { createdAt: 'asc' as const } },
  statusHistory: {
    orderBy: { createdAt: 'asc' as const },
    include: { changedBy: { select: { firstName: true, lastName: true } } },
  },
} satisfies Prisma.ReclamoInclude;

type SummaryRow = Prisma.ReclamoGetPayload<{ include: typeof summaryInclude }>;
type DetailRow = Prisma.ReclamoGetPayload<{ include: typeof detailInclude }>;

const fullName = (p: { firstName: string; lastName: string } | null) =>
  p ? `${p.firstName} ${p.lastName}` : null;

export function toClaimSummary(
  row: SummaryRow,
  asStaff: boolean,
  holidays: readonly string[],
  now = new Date(),
): ClaimSummary {
  const open = isClaimOpen(row.status);
  return {
    id: row.id,
    code: row.code,
    category: row.category,
    status: row.status,
    subject: row.subject,
    supplyNumber: row.supply?.number ?? null,
    createdAt: row.createdAt.toISOString(),
    dueDate: row.dueDate.toISOString(),
    businessDaysLeft: open ? businessDaysLeft(now, row.dueDate, holidays) : null,
    overdue: open && row.dueDate < now,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    assignedToId: row.assignedToId,
    assignedToName: asStaff ? fullName(row.assignedTo) : null,
    ownerName: asStaff ? fullName(row.owner) : null,
  };
}

/** El ciudadano no ve notas internas, quién atendió ni datos de contacto. */
export function toClaimDetail(
  row: DetailRow,
  asStaff: boolean,
  holidays: readonly string[],
  now = new Date(),
): ClaimDetail {
  return {
    ...toClaimSummary(row, asStaff, holidays, now),
    description: row.description,
    sectorName: row.sector?.name ?? null,
    response: row.response,
    closedAt: row.closedAt?.toISOString() ?? null,
    history: row.statusHistory
      .filter((h) => asStaff || !h.isInternal)
      .map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus as ClaimStatus | null,
        toStatus: h.toStatus as ClaimStatus,
        comment: h.comment,
        isInternal: h.isInternal,
        changedBy: asStaff ? fullName(h.changedBy) : null,
        createdAt: h.createdAt.toISOString(),
      })),
    attachments: row.attachments.map((a) => ({
      id: a.id,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
    })),
    owner: asStaff
      ? {
          name: `${row.owner.firstName} ${row.owner.lastName}`,
          dni: row.owner.dni,
          phone: row.owner.phone,
          email: row.owner.email,
        }
      : null,
  };
}
