import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { analyzeReading, consumptionPeriods, type ReadingPoint } from '@aquagest/shared';
import {
  asPrisma,
  createAuditMock,
  createConfigMock,
  createPrismaMock,
  type PrismaMock,
} from '../../test/mocks';
import type { StorageDriver } from '../storage/storage';
import { ReadingsService } from './readings.service';

jest.mock('../storage/images', () => ({
  processPhoto: jest.fn(async (buffer: Buffer) => ({
    buffer,
    mimeType: 'image/jpeg',
    sizeBytes: buffer.length,
  })),
}));

// Seis lecturas mensuales con ~15 m³ por mes (como el seed).
const history: ReadingPoint[] = [
  { readingDate: '2026-05-02', value: 1214 },
  { readingDate: '2026-06-02', value: 1230 },
  { readingDate: '2026-07-02', value: 1245 },
  { readingDate: '2026-08-02', value: 1259 },
  { readingDate: '2026-09-02', value: 1275 },
  { readingDate: '2026-10-02', value: 1290 },
];

describe('análisis de consumo', () => {
  it('calcula el consumo de cada periodo y su equivalente a 30 días', () => {
    const periods = consumptionPeriods(history);
    expect(periods).toHaveLength(5);
    expect(periods[0]).toEqual({
      from: '2026-05-02',
      to: '2026-06-02',
      days: 31,
      consumption: 16,
      monthly: 15.48,
    });
  });

  it('un consumo habitual es normal', () => {
    const result = analyzeReading(history, { readingDate: '2026-11-02', value: 1306 }, 40);
    expect(result).toMatchObject({
      status: 'NORMAL',
      consumption: 16,
      days: 31,
      isAnomalous: false,
      periodsUsed: 5,
    });
    // (15.48 + 15 + 13.55 + 15.48 + 15) / 5
    expect(result.average).toBe(14.9);
  });

  it('marca como anómalo un consumo que supera el promedio en más del umbral', () => {
    const result = analyzeReading(history, { readingDate: '2026-11-02', value: 1325 }, 40);
    expect(result.status).toBe('ANOMALOUS');
    expect(result.consumption).toBe(35);
    expect(result.deviationPercent).toBeGreaterThan(100);
  });

  it('normaliza periodos de distinta duración: 15 m³ en 15 días es el doble de lo habitual', () => {
    const result = analyzeReading(history, { readingDate: '2026-10-17', value: 1305 }, 40);
    expect(result.monthly).toBe(30);
    expect(result.isAnomalous).toBe(true);
  });

  it('respeta el umbral configurado', () => {
    // ~+34 %: anómalo con umbral 30 %, normal con 40 %.
    const next = { readingDate: '2026-11-01', value: 1310 };
    expect(analyzeReading(history, next, 30).isAnomalous).toBe(true);
    expect(analyzeReading(history, next, 40).isAnomalous).toBe(false);
  });

  it('sin historial suficiente no marca nada', () => {
    expect(analyzeReading([], { readingDate: '2026-11-01', value: 10 }, 40).status).toBe(
      'FIRST_READING',
    );
    const twoReadings = history.slice(0, 2);
    expect(
      analyzeReading(twoReadings, { readingDate: '2026-07-02', value: 1400 }, 40),
    ).toMatchObject({
      status: 'INSUFFICIENT_HISTORY',
      isAnomalous: false,
    });
  });

  it('rechaza lecturas menores a la anterior o con fecha no posterior', () => {
    expect(analyzeReading(history, { readingDate: '2026-11-02', value: 1280 }, 40).status).toBe(
      'LOWER_THAN_PREVIOUS',
    );
    expect(analyzeReading(history, { readingDate: '2026-10-02', value: 1300 }, 40).status).toBe(
      'NOT_AFTER_LAST',
    );
  });
});

describe('ReadingsService', () => {
  let prisma: PrismaMock;
  let storage: { put: jest.Mock; get: jest.Mock; delete: jest.Mock };
  let service: ReadingsService;
  const citizen = { id: 'u-ciu', role: 'CIUDADANO' as const };
  const meta = { ip: null, userAgent: null };
  const photo = { buffer: Buffer.from('foto') } as Express.Multer.File;

  beforeEach(() => {
    prisma = createPrismaMock();
    storage = { put: jest.fn(), get: jest.fn(), delete: jest.fn() };
    service = new ReadingsService(
      asPrisma(prisma),
      createAuditMock(),
      createConfigMock({ ANOMALY_THRESHOLD_PERCENT: 40, MAX_UPLOAD_MB: 5 }) as never,
      storage as unknown as StorageDriver,
    );
    prisma.suministro.findUnique.mockResolvedValue({
      id: 's-1',
      ownerId: citizen.id,
      number: '10045872',
      address: null,
      sector: null,
    });
    prisma.lecturaMedidor.findMany.mockResolvedValue(
      history.map((h) => ({
        readingDate: new Date(`${h.readingDate}T00:00:00Z`),
        value: new Prisma.Decimal(h.value),
      })),
    );
    prisma.lecturaMedidor.create.mockImplementation(({ data }) =>
      Promise.resolve({
        id: 'l-new',
        ...data,
        value: new Prisma.Decimal(data.value),
        consumption: data.consumption === null ? null : new Prisma.Decimal(data.consumption),
        averageConsumption:
          data.averageConsumption === null ? null : new Prisma.Decimal(data.averageConsumption),
        deviationPercent:
          data.deviationPercent === null ? null : new Prisma.Decimal(data.deviationPercent),
        createdAt: new Date(),
      }),
    );
  });

  it('guarda la lectura con la foto y el resultado del análisis', async () => {
    const { reading, analysis } = await service.create(
      's-1',
      { value: 1325, readingDate: '2026-11-02' },
      photo,
      citizen,
      meta,
    );

    expect(storage.put.mock.calls[0][0]).toMatch(/^lecturas\/s-1\/[0-9a-f-]+\.jpg$/);
    expect(analysis.status).toBe('ANOMALOUS');
    expect(reading).toMatchObject({
      readingDate: '2026-11-02',
      value: 1325,
      consumption: 35,
      isAnomalous: true,
      hasPhoto: true,
    });
  });

  it('exige la foto del medidor', async () => {
    await expect(service.create('s-1', { value: 1300 }, undefined, citizen, meta)).rejects.toThrow(
      /foto del medidor/,
    );
  });

  it('no acepta fechas futuras ni lecturas menores a la anterior', async () => {
    await expect(
      service.create('s-1', { value: 1300, readingDate: '2099-01-01' }, photo, citizen, meta),
    ).rejects.toThrow(/futura/);
    await expect(
      service.create('s-1', { value: 1100, readingDate: '2026-11-02' }, photo, citizen, meta),
    ).rejects.toThrow(/menor que la anterior \(1290 m³\)/);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('solo el titular registra lecturas de su suministro', async () => {
    prisma.suministro.findUnique.mockResolvedValue({ id: 's-1', ownerId: 'otro', sector: null });
    await expect(
      service.create('s-1', { value: 1300 }, photo, citizen, meta),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el personal puede ver el historial pero no registrar lecturas ajenas', async () => {
    prisma.suministro.findUnique.mockResolvedValue({
      id: 's-1',
      ownerId: 'otro',
      number: '1',
      address: null,
      sector: null,
    });
    prisma.lecturaMedidor.findMany.mockResolvedValue([]);
    const operator = { id: 'u-ope', role: 'OPERADOR' as const };
    await expect(service.overview('s-1', operator)).resolves.toMatchObject({ readings: [] });
    await expect(
      service.create('s-1', { value: 1300 }, photo, operator, meta),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('borra la foto si la BD rechaza la lectura duplicada', async () => {
    prisma.lecturaMedidor.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: 'test' }),
    );
    await expect(
      service.create('s-1', { value: 1306, readingDate: '2026-11-02' }, photo, citizen, meta),
    ).rejects.toThrow(/esa fecha/);
    expect(storage.delete).toHaveBeenCalledWith(storage.put.mock.calls[0][0]);
  });
});
