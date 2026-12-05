import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  analyzeReading,
  consumptionPeriods,
  HISTORY_PERIODS,
  isStaffRole,
  limaParts,
  type AnomalousReading,
  type ConsumptionAnalysis,
  type MeterReading,
  type Paginated,
  type ReadingPoint,
  type ReadingsOverview,
} from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta, RequestUser } from '../common/auth.types';
import { paginated, toSkipTake } from '../common/pagination';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { processPhoto } from '../storage/images';
import { STORAGE_DRIVER, type StorageDriver } from '../storage/storage';
import type { AnomalousQueryDto, CreateReadingDto } from './readings.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Lecturas que se muestran en el historial del ciudadano (~2 años mensuales). */
const OVERVIEW_LIMIT = 24;

type ReadingRow = Prisma.LecturaMedidorGetPayload<object>;

const num = (d: Prisma.Decimal | null) => (d === null ? null : d.toNumber());
const dateKey = (d: Date) => d.toISOString().slice(0, 10);

export function toMeterReading(row: ReadingRow): MeterReading {
  return {
    id: row.id,
    readingDate: dateKey(row.readingDate),
    value: row.value.toNumber(),
    consumption: num(row.consumption),
    averageConsumption: num(row.averageConsumption),
    deviationPercent: num(row.deviationPercent),
    isAnomalous: row.isAnomalous,
    hasPhoto: Boolean(row.photoKey),
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ReadingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
    @Inject(STORAGE_DRIVER) private readonly storage: StorageDriver,
  ) {}

  private get threshold(): number {
    return this.config.get('ANOMALY_THRESHOLD_PERCENT', { infer: true });
  }

  /** El suministro debe ser del ciudadano; el personal puede consultar cualquiera. */
  private async supplyFor(supplyId: string, actor: RequestUser, write: boolean) {
    const supply = await this.prisma.suministro.findUnique({
      where: { id: supplyId },
      include: { sector: { select: { name: true } } },
    });
    const allowed = supply && (supply.ownerId === actor.id || (!write && isStaffRole(actor.role)));
    if (!supply || !allowed) throw new NotFoundException('Suministro no encontrado');
    return supply;
  }

  async overview(supplyId: string, actor: RequestUser): Promise<ReadingsOverview> {
    const supply = await this.supplyFor(supplyId, actor, false);
    const rows = await this.prisma.lecturaMedidor.findMany({
      where: { supplyId },
      orderBy: { readingDate: 'desc' },
      take: OVERVIEW_LIMIT,
    });
    const points = rows.map((r) => ({
      readingDate: dateKey(r.readingDate),
      value: r.value.toNumber(),
    }));
    const periods = consumptionPeriods(points);
    const recent = periods.slice(-HISTORY_PERIODS);
    return {
      supply: {
        id: supply.id,
        number: supply.number,
        address: supply.address,
        sectorName: supply.sector?.name ?? null,
      },
      readings: rows.map(toMeterReading),
      periods,
      average: recent.length
        ? Math.round((recent.reduce((s, p) => s + p.monthly, 0) / recent.length) * 100) / 100
        : null,
      thresholdPercent: this.threshold,
    };
  }

  async create(
    supplyId: string,
    dto: CreateReadingDto,
    file: Express.Multer.File | undefined,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<{ reading: MeterReading; analysis: ConsumptionAnalysis }> {
    await this.supplyFor(supplyId, actor, true);
    if (!file) throw new BadRequestException('Toma una foto del medidor donde se vean los números');

    const today = limaParts(new Date()).dateKey;
    const readingDate = dto.readingDate ?? today;
    if (readingDate > today)
      throw new BadRequestException('La fecha de la lectura no puede ser futura');

    const history: ReadingPoint[] = (
      await this.prisma.lecturaMedidor.findMany({
        where: { supplyId },
        orderBy: { readingDate: 'asc' },
        select: { readingDate: true, value: true },
      })
    ).map((r) => ({ readingDate: dateKey(r.readingDate), value: r.value.toNumber() }));

    const analysis = analyzeReading(history, { readingDate, value: dto.value }, this.threshold);
    if (analysis.status === 'NOT_AFTER_LAST') {
      throw new BadRequestException(
        `Ya tienes una lectura del ${analysis.previous!.readingDate} o posterior. Registra una lectura más reciente.`,
      );
    }
    if (analysis.status === 'LOWER_THAN_PREVIOUS') {
      throw new BadRequestException(
        `La lectura no puede ser menor que la anterior (${analysis.previous!.value} m³). Revisa los números del medidor.`,
      );
    }

    const maxBytes = this.config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;
    const photo = await processPhoto(file.buffer, maxBytes);
    const photoKey = `lecturas/${supplyId}/${randomUUID()}.jpg`;
    await this.storage.put(photoKey, photo.buffer, photo.mimeType);

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.lecturaMedidor.create({
          data: {
            supplyId,
            userId: actor.id,
            value: dto.value,
            readingDate: new Date(`${readingDate}T00:00:00Z`),
            photoKey,
            consumption: analysis.consumption,
            averageConsumption: analysis.average,
            deviationPercent: analysis.deviationPercent,
            isAnomalous: analysis.isAnomalous,
          },
        });
        await this.audit.log(
          {
            userId: actor.id,
            action: 'REGISTRAR_LECTURA',
            entity: 'LecturaMedidor',
            entityId: created.id,
            after: {
              supplyId,
              readingDate,
              value: dto.value,
              status: analysis.status,
              deviationPercent: analysis.deviationPercent,
            },
            meta,
          },
          tx,
        );
        return created;
      });
      return { reading: toMeterReading(row), analysis };
    } catch (error) {
      try {
        await this.storage.delete(photoKey);
      } catch {
        // La foto huérfana no impide informar el error original.
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya registraste una lectura en esa fecha');
      }
      throw error;
    }
  }

  async photo(supplyId: string, readingId: string, actor: RequestUser) {
    await this.supplyFor(supplyId, actor, false);
    const row = await this.prisma.lecturaMedidor.findFirst({ where: { id: readingId, supplyId } });
    if (!row?.photoKey) throw new NotFoundException('Foto no encontrada');
    return { buffer: await this.storage.get(row.photoKey), mimeType: 'image/jpeg' };
  }

  /** Para el panel: lecturas anómalas recientes, más desviadas primero. */
  async anomalous(query: AnomalousQueryDto): Promise<Paginated<AnomalousReading>> {
    const where: Prisma.LecturaMedidorWhereInput = {
      isAnomalous: true,
      createdAt: { gte: new Date(Date.now() - (query.days ?? 60) * DAY_MS) },
      ...(query.sectorId ? { supply: { sectorId: query.sectorId } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.lecturaMedidor.findMany({
        where,
        include: {
          supply: {
            select: {
              number: true,
              sector: { select: { name: true } },
              owner: { select: { firstName: true, lastName: true, phone: true } },
            },
          },
        },
        orderBy: [{ deviationPercent: 'desc' }, { createdAt: 'desc' }],
        ...toSkipTake(query),
      }),
      this.prisma.lecturaMedidor.count({ where }),
    ]);
    return paginated(
      rows.map((r) => ({
        ...toMeterReading(r),
        supplyId: r.supplyId,
        supplyNumber: r.supply.number,
        ownerName: r.supply.owner ? `${r.supply.owner.firstName} ${r.supply.owner.lastName}` : null,
        ownerPhone: r.supply.owner?.phone ?? null,
        sectorName: r.supply.sector?.name ?? null,
      })),
      total,
      query,
    );
  }
}
