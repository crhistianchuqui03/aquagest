import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  slotsOverlap,
  timeToMinutes,
  type Paginated,
  type ScheduleItem,
  type SectorBoundary,
  type SectorDetail,
  type SectorFeatureCollection,
  type SectorOption,
} from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta, RequestUser } from '../common/auth.types';
import { paginated, toSkipTake } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateSectorDto,
  ListSectorsQueryDto,
  ScheduleItemDto,
  UpdateSectorDto,
} from './dto/sectors.dto';
import { parseBoundary } from './geometry';

/** Área mínima (m²) para considerar que dos sectores se superponen (bordes compartidos no cuentan). */
const OVERLAP_TOLERANCE_M2 = 100;

const scheduleOrder = [{ dayOfWeek: 'asc' as const }, { startTime: 'asc' as const }];
const withSchedules = { schedules: { orderBy: scheduleOrder } } satisfies Prisma.SectorInclude;
type SectorWithSchedules = Prisma.SectorGetPayload<{ include: typeof withSchedules }>;

@Injectable()
export class SectorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  options(): Promise<SectorOption[]> {
    return this.prisma.sector.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Sectores activos como GeoJSON para dibujarlos en el mapa. */
  async featureCollection(): Promise<SectorFeatureCollection> {
    const sectors = await this.prisma.sector.findMany({
      where: { isActive: true, boundaryGeoJson: { not: Prisma.DbNull } },
      select: { id: true, code: true, name: true, boundaryGeoJson: true },
      orderBy: { name: 'asc' },
    });
    return {
      type: 'FeatureCollection',
      features: sectors.map((s) => ({
        type: 'Feature',
        geometry: s.boundaryGeoJson as unknown as SectorBoundary,
        properties: { id: s.id, code: s.code, name: s.name },
      })),
    };
  }

  async list(query: ListSectorsQueryDto): Promise<Paginated<SectorDetail>> {
    const where: Prisma.SectorWhereInput = query.includeInactive ? {} : { isActive: true };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.sector.findMany({
        where,
        include: withSchedules,
        orderBy: { name: 'asc' },
        ...toSkipTake(query),
      }),
      this.prisma.sector.count({ where }),
    ]);
    return paginated(rows.map(toSectorDetail), total, query);
  }

  async detail(id: string): Promise<SectorDetail> {
    const sector = await this.prisma.sector.findUnique({ where: { id }, include: withSchedules });
    if (!sector) throw new NotFoundException('Sector no encontrado');
    return toSectorDetail(sector);
  }

  /** Sector que contiene un punto (consulta espacial con índice GiST). */
  async locate(lat: number, lng: number): Promise<SectorOption | null> {
    const rows = await this.prisma.$queryRaw<SectorOption[]>`
      SELECT id, code, name FROM sectores
      WHERE is_active AND geom IS NOT NULL
        AND ST_Contains(geom, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326))
      LIMIT 1`;
    return rows[0] ?? null;
  }

  async create(dto: CreateSectorDto, actor: RequestUser, meta: RequestMeta): Promise<SectorDetail> {
    const boundary = await this.validateBoundary(dto.boundary, null);
    try {
      const sector = await this.prisma.$transaction(async (tx) => {
        const created = await tx.sector.create({
          data: {
            code: dto.code,
            name: dto.name,
            description: dto.description || null,
            isActive: dto.isActive ?? true,
            boundaryGeoJson: boundary as unknown as Prisma.InputJsonValue,
          },
          include: withSchedules,
        });
        await this.audit.log(
          {
            userId: actor.id,
            action: 'CREAR',
            entity: 'Sector',
            entityId: created.id,
            after: { ...toSectorDetail(created) },
            meta,
          },
          tx,
        );
        return created;
      });
      return toSectorDetail(sector);
    } catch (error) {
      throw mapUniqueError(error);
    }
  }

  async update(
    id: string,
    dto: UpdateSectorDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<SectorDetail> {
    const current = await this.prisma.sector.findUnique({ where: { id }, include: withSchedules });
    if (!current) throw new NotFoundException('Sector no encontrado');
    const boundary = dto.boundary ? await this.validateBoundary(dto.boundary, id) : undefined;

    try {
      const sector = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.sector.update({
          where: { id },
          data: {
            ...(dto.code !== undefined ? { code: dto.code } : {}),
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.description !== undefined ? { description: dto.description || null } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
            ...(boundary ? { boundaryGeoJson: boundary as unknown as Prisma.InputJsonValue } : {}),
          },
          include: withSchedules,
        });
        await this.audit.log(
          {
            userId: actor.id,
            action: 'ACTUALIZAR',
            entity: 'Sector',
            entityId: id,
            before: { ...toSectorDetail(current) },
            after: { ...toSectorDetail(updated) },
            meta,
          },
          tx,
        );
        return updated;
      });
      return toSectorDetail(sector);
    } catch (error) {
      throw mapUniqueError(error);
    }
  }

  async replaceSchedules(
    id: string,
    items: ScheduleItemDto[],
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<ScheduleItem[]> {
    const sector = await this.prisma.sector.findUnique({ where: { id }, include: withSchedules });
    if (!sector) throw new NotFoundException('Sector no encontrado');
    validateSchedule(items);

    return this.prisma.$transaction(async (tx) => {
      await tx.horarioAbastecimiento.deleteMany({ where: { sectorId: id } });
      await tx.horarioAbastecimiento.createMany({
        data: items.map((i) => ({ ...i, notes: i.notes || null, sectorId: id })),
      });
      const saved = await tx.horarioAbastecimiento.findMany({
        where: { sectorId: id },
        orderBy: scheduleOrder,
      });
      await this.audit.log(
        {
          userId: actor.id,
          action: 'ACTUALIZAR_HORARIO',
          entity: 'Sector',
          entityId: id,
          before: { schedules: sector.schedules.map(toScheduleItem) },
          after: { schedules: saved.map(toScheduleItem) },
          meta,
        },
        tx,
      );
      return saved.map(toScheduleItem);
    });
  }

  /** Forma GeoJSON + validez topológica (PostGIS) + sin superposición con otros sectores. */
  private async validateBoundary(
    value: unknown,
    excludeId: string | null,
  ): Promise<SectorBoundary> {
    const parsed = parseBoundary(value);
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const json = JSON.stringify(parsed.boundary);

    const [validity] = await this.prisma.$queryRaw<{ valid: boolean; reason: string }[]>`
      SELECT ST_IsValid(g) AS valid, ST_IsValidReason(g) AS reason
      FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326) AS g) t`;
    if (!validity?.valid) {
      throw new BadRequestException(
        `El polígono no es válido (${validity?.reason ?? 'geometría inválida'}). Revisa que los bordes no se crucen.`,
      );
    }

    const overlapping = await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT s.name FROM sectores s
      WHERE s.geom IS NOT NULL AND s.is_active
        AND (${excludeId}::uuid IS NULL OR s.id <> ${excludeId}::uuid)
        AND ST_Intersects(s.geom, ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326))
        AND ST_Area(ST_Intersection(s.geom, ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326))::geography)
            > ${OVERLAP_TOLERANCE_M2}`;
    if (overlapping.length > 0) {
      throw new ConflictException(
        `El polígono se superpone con: ${overlapping.map((o) => o.name).join(', ')}`,
      );
    }
    return parsed.boundary;
  }
}

/** Reglas del horario: inicio antes que fin y sin turnos superpuestos en un mismo día. */
export function validateSchedule(items: ScheduleItemDto[]): void {
  for (const item of items) {
    if (timeToMinutes(item.startTime) >= timeToMinutes(item.endTime)) {
      throw new BadRequestException(
        `Turno inválido (${item.startTime}–${item.endTime}): la hora de fin debe ser posterior a la de inicio`,
      );
    }
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (slotsOverlap(items[i], items[j])) {
        throw new BadRequestException(
          `Los turnos ${items[i].startTime}–${items[i].endTime} y ${items[j].startTime}–${items[j].endTime} del día ${items[i].dayOfWeek} se superponen`,
        );
      }
    }
  }
}

function toScheduleItem(s: {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  notes: string | null;
}): ScheduleItem {
  return {
    id: s.id,
    dayOfWeek: s.dayOfWeek,
    startTime: s.startTime,
    endTime: s.endTime,
    notes: s.notes,
  };
}

function toSectorDetail(sector: SectorWithSchedules): SectorDetail {
  return {
    id: sector.id,
    code: sector.code,
    name: sector.name,
    description: sector.description,
    isActive: sector.isActive,
    boundary: (sector.boundaryGeoJson as unknown as SectorBoundary | null) ?? null,
    schedules: sector.schedules.map(toScheduleItem),
  };
}

function mapUniqueError(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new ConflictException('Ya existe un sector con ese código o nombre');
  }
  return error;
}
