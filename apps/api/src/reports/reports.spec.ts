import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EXPORT_MAX_ROWS } from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import { asPrisma, createAuditMock, createPrismaMock, type PrismaMock } from '../../test/mocks';
import { escapeCell, toCsv } from './csv';
import { DashboardService } from './dashboard.service';
import { resolveRange } from './date-range';
import { ExportsService } from './exports.service';

const NOW = new Date('2026-12-05T15:00:00Z'); // 10:00 en Lima
const meta = { ip: '10.0.0.1', userAgent: 'jest' };

describe('periodo del reporte (hora de Lima)', () => {
  it('por defecto son los últimos 30 días incluido hoy', () => {
    const range = resolveRange({}, NOW);
    expect(range).toMatchObject({ from: '2026-11-06', to: '2026-12-05' });
    expect(range.start.toISOString()).toBe('2026-11-06T05:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-06T05:00:00.000Z');
  });

  it('rechaza un periodo invertido, demasiado largo o una fecha imposible', () => {
    expect(() => resolveRange({ from: '2026-12-05', to: '2026-12-01' }, NOW)).toThrow(
      BadRequestException,
    );
    expect(() => resolveRange({ from: '2025-01-01', to: '2026-12-01' }, NOW)).toThrow(/366 días/);
    expect(() => resolveRange({ from: '2026-02-31', to: '2026-03-05' }, NOW)).toThrow(
      /Fecha inválida/,
    );
  });
});

describe('CSV', () => {
  it('escapa comas, comillas y saltos de línea', () => {
    expect(escapeCell('Jr. Lima, cuadra 3')).toBe('"Jr. Lima, cuadra 3"');
    expect(escapeCell('dijo "urgente"')).toBe('"dijo ""urgente"""');
    expect(escapeCell('línea 1\nlínea 2')).toBe('"línea 1\nlínea 2"');
  });

  it('neutraliza fórmulas de Excel pero respeta los números negativos', () => {
    expect(escapeCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(escapeCell('@SUMA(A1)')).toBe("'@SUMA(A1)");
    expect(escapeCell('-12.5')).toBe('-12.5');
  });

  it('lleva BOM, CRLF y fechas en hora de Lima', () => {
    const csv = toCsv(
      [
        { header: 'Fecha', value: (r: { d: Date; ok: boolean }) => r.d },
        { header: 'A tiempo', value: (r) => r.ok },
      ],
      [{ d: new Date('2026-12-01T03:30:00Z'), ok: true }],
    );
    expect(csv).toBe('﻿Fecha,A tiempo\r\n2026-11-30 22:30,Sí\r\n');
  });
});

describe('DashboardService', () => {
  let prisma: PrismaMock;
  let service: DashboardService;
  const range = resolveRange({}, NOW);

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new DashboardService(asPrisma(prisma));
    prisma.incidencia.groupBy.mockImplementation(({ by, where }) => {
      if (by[0] === 'type')
        return [
          { type: 'FUGA', _count: { _all: 3 } },
          { type: 'SIN_AGUA', _count: { _all: 1 } },
        ];
      // Por sector: en el periodo (createdAt) o abiertas (status).
      return where.createdAt
        ? [
            { sectorId: 's-centro', _count: { _all: 5 } },
            { sectorId: null, _count: { _all: 2 } },
          ]
        : [{ sectorId: 's-centro', _count: { _all: 3 } }];
    });
    prisma.incidencia.count.mockResolvedValueOnce(1).mockResolvedValueOnce(9);
    prisma.reclamo.groupBy.mockImplementation(({ by, where }) => {
      if (by[0] === 'sectorId') return [{ sectorId: 's-chilla', _count: { _all: 2 } }];
      return where.closedAt
        ? [{ status: 'RESUELTO', _count: { _all: 4 } }]
        : [
            { status: 'RECIBIDO', _count: { _all: 2 } },
            { status: 'EN_ATENCION', _count: { _all: 1 } },
          ];
    });
    prisma.reclamo.count.mockResolvedValueOnce(1).mockResolvedValueOnce(6);
    prisma.$queryRaw
      .mockResolvedValueOnce([{ count: 4, hours: 26.44 }])
      .mockResolvedValueOnce([{ count: 4, hours: 150.04, onTime: 3 }]);
    prisma.lecturaMedidor.count.mockResolvedValue(2);
    prisma.sector.findMany.mockResolvedValue([
      { id: 's-centro', name: 'Centro' },
      { id: 's-chilla', name: 'Chilla' },
    ]);
  });

  it('resume incidencias, reclamos y lecturas', async () => {
    const summary = await service.summary(range, NOW);
    expect(summary.incidents).toMatchObject({
      open: 4,
      unassigned: 1,
      reported: 9,
      resolved: 4,
      avgResolutionHours: 26.4,
    });
    expect(summary.incidents.openByType).toMatchObject({ FUGA: 3, SIN_AGUA: 1, OTRO: 0 });
    expect(summary.claims).toMatchObject({
      open: 3,
      overdue: 1,
      filed: 6,
      avgResponseHours: 150,
      onTimePercent: 75,
    });
    expect(summary.claims.byStatus).toEqual({
      RECIBIDO: 2,
      EN_REVISION: 0,
      EN_ATENCION: 1,
      RESUELTO: 4,
      RECHAZADO: 0,
    });
    expect(summary.readings.anomalous).toBe(2);
  });

  it('arma el mapa de calor por sector, con los más afectados primero', async () => {
    const summary = await service.summary(range, NOW);
    expect(summary.sectors).toEqual([
      { sectorId: 's-centro', name: 'Centro', incidents: 5, openIncidents: 3, openClaims: 0 },
      { sectorId: 's-chilla', name: 'Chilla', incidents: 0, openIncidents: 0, openClaims: 2 },
    ]);
    expect(summary.incidentsWithoutSector).toBe(2);
  });

  it('sin resoluciones ni respuestas, los promedios quedan vacíos', async () => {
    prisma.$queryRaw.mockReset();
    prisma.$queryRaw
      .mockResolvedValueOnce([{ count: 0, hours: null }])
      .mockResolvedValueOnce([{ count: 0, hours: null, onTime: 0 }]);
    const summary = await service.summary(range, NOW);
    expect(summary.incidents.avgResolutionHours).toBeNull();
    expect(summary.claims.avgResponseHours).toBeNull();
    expect(summary.claims.onTimePercent).toBeNull();
  });
});

describe('ExportsService', () => {
  let prisma: PrismaMock;
  let audit: ReturnType<typeof createAuditMock>;
  let service: ExportsService;
  const range = resolveRange({ from: '2026-11-01', to: '2026-11-30' }, NOW);
  const supervisor = { id: 'sup-1', role: 'SUPERVISOR' as const };
  const admin = { id: 'adm-1', role: 'ADMIN' as const };

  beforeEach(() => {
    prisma = createPrismaMock();
    audit = createAuditMock();
    service = new ExportsService(asPrisma(prisma), audit);
  });

  it('exporta incidencias sin datos personales y audita la descarga', async () => {
    prisma.incidencia.findMany.mockResolvedValue([
      {
        number: 148,
        createdAt: new Date('2026-11-10T13:00:00Z'),
        type: 'FUGA',
        status: 'RESUELTA',
        sector: { name: 'Centro' },
        crew: { name: 'Cuadrilla Norte' },
        address: 'Jr. San Román 120',
        latitude: -15.4997,
        longitude: -70.1331,
        description: 'Fuga en la vereda',
        resolvedAt: new Date('2026-11-11T01:00:00Z'),
      },
    ]);
    const result = await service.export('incidencias', range, supervisor, meta);

    const [query] = prisma.incidencia.findMany.mock.calls[0];
    expect(query.where.createdAt).toEqual({ gte: range.start, lt: range.end });
    expect(query.take).toBe(EXPORT_MAX_ROWS + 1);
    expect(query.include).not.toHaveProperty('reporter');
    const lines = result.csv.split('\r\n');
    expect(lines[0]).toContain('Número,Fecha de reporte,Tipo,Estado');
    expect(lines[1]).toBe(
      '148,2026-11-10 08:00,FUGA,RESUELTA,Centro,Cuadrilla Norte,Jr. San Román 120,' +
        '-15.4997,-70.1331,Fuga en la vereda,2026-11-10 20:00,12',
    );
    expect(result).toMatchObject({
      filename: 'aquagest-incidencias-2026-11-01_2026-11-30.csv',
      rows: 1,
      truncated: false,
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'sup-1',
        action: 'EXPORTAR',
        entity: 'Reporte',
        entityId: 'incidencias',
        after: { from: '2026-11-01', to: '2026-11-30', rows: 1, truncated: false },
      }),
    );
  });

  it('marca los reclamos vencidos y si se respondieron a tiempo', async () => {
    const base = {
      category: 'FACTURACION',
      subject: 'Recibo elevado',
      owner: { firstName: 'Luis', lastName: 'Mamani' },
      assignedTo: null,
      supply: { number: '10045872' },
      sector: { name: 'Centro' },
      createdAt: new Date('2026-11-02T15:00:00Z'),
    };
    prisma.reclamo.findMany.mockResolvedValue([
      {
        ...base,
        code: 'AQG-2026-000001',
        status: 'EN_REVISION',
        dueDate: new Date('2026-11-24T05:00:00Z'),
        respondedAt: null,
      },
      {
        ...base,
        code: 'AQG-2026-000002',
        status: 'RESUELTO',
        dueDate: new Date('2026-11-24T05:00:00Z'),
        respondedAt: new Date('2026-11-07T15:00:00Z'),
      },
    ]);
    const { csv } = await service.export('reclamos', range, supervisor, meta, NOW);
    const [, overdue, answered] = csv.split('\r\n');
    expect(overdue).toContain('AQG-2026-000001');
    expect(overdue).toMatch(/,Sí,,,$/); // vencido, sin respuesta
    expect(answered).toMatch(/,No,2026-11-07 10:00,Sí,5$/);
  });

  it('avisa cuando recorta el archivo al máximo de filas', async () => {
    const row = {
      readingDate: new Date('2026-11-02T00:00:00Z'),
      supply: { number: '1', owner: null, sector: null },
      value: new Prisma.Decimal(10),
      consumption: null,
      averageConsumption: null,
      deviationPercent: null,
      createdAt: NOW,
    };
    prisma.lecturaMedidor.findMany.mockResolvedValue(
      Array.from({ length: EXPORT_MAX_ROWS + 1 }, () => row),
    );
    const result = await service.export('lecturas-anomalas', range, supervisor, meta);
    expect(result).toMatchObject({ rows: EXPORT_MAX_ROWS, truncated: true });
    expect(result.csv.split('\r\n')[1]).toMatch(/^2026-11-02,1,,,10,/);
  });

  it('solo un administrador exporta la auditoría', async () => {
    await expect(service.export('auditoria', range, supervisor, meta)).rejects.toThrow(
      ForbiddenException,
    );
    expect(audit.log).not.toHaveBeenCalled();

    prisma.auditoria.findMany.mockResolvedValue([]);
    const result = await service.export('auditoria', range, admin, meta);
    expect(result.csv).toBe('﻿Fecha,Usuario,Correo,Rol,Acción,Entidad,Id,IP,Antes,Después\r\n');
  });
});

describe('AuditService.list', () => {
  it('filtra por entidad, acción y persona, con los más recientes primero', async () => {
    const prisma = createPrismaMock();
    const service = new AuditService(asPrisma(prisma));
    const range = resolveRange({}, NOW);
    prisma.auditoria.findMany.mockResolvedValue([
      {
        id: 'a-1',
        createdAt: NOW,
        action: 'CAMBIAR_ESTADO',
        entity: 'Reclamo',
        entityId: 'c-1',
        before: { status: 'RECIBIDO' },
        after: { status: 'EN_REVISION' },
        ip: '10.0.0.1',
        userAgent: 'jest',
        user: {
          id: 'u-op',
          firstName: 'Rosa',
          lastName: 'Huanca',
          email: 'operador@aquagest.local',
          role: { name: 'OPERADOR' },
        },
      },
    ]);
    prisma.auditoria.count.mockResolvedValue(1);

    const page = await service.list(
      { entity: 'Reclamo', action: 'CAMBIAR_ESTADO', user: 'rosa', ...range },
      { page: 1, pageSize: 20 },
    );

    const [query] = prisma.auditoria.findMany.mock.calls[0];
    expect(query.where).toMatchObject({
      entity: 'Reclamo',
      action: 'CAMBIAR_ESTADO',
      createdAt: { gte: range.start, lt: range.end },
    });
    expect(query.where.user.OR[0]).toEqual({ email: { contains: 'rosa', mode: 'insensitive' } });
    expect(query.orderBy).toEqual({ createdAt: 'desc' });
    expect(page.items[0]).toMatchObject({
      user: { name: 'Rosa Huanca', role: 'OPERADOR' },
      before: { status: 'RECIBIDO' },
      after: { status: 'EN_REVISION' },
    });
    expect(page.total).toBe(1);
  });
});
