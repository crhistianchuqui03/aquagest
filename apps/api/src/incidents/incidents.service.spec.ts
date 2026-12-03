import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  asPrisma,
  createAuditMock,
  createConfigMock,
  createPrismaMock,
  type PrismaMock,
} from '../../test/mocks';
import type { NotificationsService } from '../notifications/notifications.service';
import type { StorageDriver } from '../storage/storage';
import { IncidentsService } from './incidents.service';

jest.mock('../storage/images', () => ({
  processPhoto: jest.fn(async (buffer: Buffer) => ({
    buffer,
    mimeType: 'image/jpeg',
    sizeBytes: buffer.length,
  })),
}));

const citizen = { id: 'u-ciu', role: 'CIUDADANO' as const };
const otherCitizen = { id: 'u-otro', role: 'CIUDADANO' as const };
const operator = { id: 'u-ope', role: 'OPERADOR' as const };
const meta = { ip: null, userAgent: null };
const file = (name: string) => ({ buffer: Buffer.from(name) }) as Express.Multer.File;

function row(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-03T12:00:00Z');
  return {
    id: 'inc-1',
    number: 148,
    type: 'FUGA',
    status: 'REPORTADA',
    description: 'Fuga en la vereda desde la mañana',
    latitude: -15.493512,
    longitude: -70.134498,
    address: 'Jr. San Román 345',
    reporterId: citizen.id,
    sectorId: 's-1',
    crewId: null,
    clientId: null,
    resolvedAt: null,
    createdAt: now,
    updatedAt: now,
    sector: { name: 'Centro' },
    crew: null,
    _count: { photos: 1 },
    photos: [{ id: 'f-1', mimeType: 'image/jpeg', sizeBytes: 1200 }],
    reporter: { firstName: 'Luis', lastName: 'Mamani', phone: '951000004' },
    statusHistory: [
      {
        id: 'h-1',
        fromStatus: null,
        toStatus: 'REPORTADA',
        comment: null,
        isInternal: false,
        createdAt: now,
        changedBy: { firstName: 'Luis', lastName: 'Mamani' },
      },
      {
        id: 'h-2',
        fromStatus: null,
        toStatus: 'REPORTADA',
        comment: 'Zona comercial, prioridad',
        isInternal: true,
        createdAt: now,
        changedBy: { firstName: 'Rosa', lastName: 'Huanca' },
      },
    ],
    ...overrides,
  };
}

describe('IncidentsService', () => {
  let prisma: PrismaMock;
  let storage: { put: jest.Mock; get: jest.Mock; delete: jest.Mock };
  let notifications: { sendToUsers: jest.Mock };
  let service: IncidentsService;

  beforeEach(() => {
    prisma = createPrismaMock();
    storage = { put: jest.fn(), get: jest.fn(), delete: jest.fn() };
    notifications = { sendToUsers: jest.fn().mockResolvedValue({}) };
    service = new IncidentsService(
      asPrisma(prisma),
      createAuditMock(),
      notifications as unknown as NotificationsService,
      createConfigMock({ MAX_UPLOAD_MB: 5 }) as never,
      storage as unknown as StorageDriver,
    );
    prisma.incidencia.findUnique.mockResolvedValue(row());
    prisma.usuario.findUnique.mockResolvedValue({ id: citizen.id, phone: '951000004' });
  });

  describe('create', () => {
    const dto = {
      type: 'FUGA' as const,
      description: 'Fuga en la vereda desde la mañana',
      latitude: -15.4935,
      longitude: -70.1345,
    };

    it('guarda las fotos en el almacenamiento y crea el reporte con su historial', async () => {
      const { created } = await service.create(dto, [file('a'), file('b')], citizen, meta);

      expect(created).toBe(true);
      expect(storage.put).toHaveBeenCalledTimes(2);
      expect(storage.put.mock.calls[0][0]).toMatch(/^incidencias\/[0-9a-f-]+\/[0-9a-f-]+\.jpg$/);
      const data = prisma.incidencia.create.mock.calls[0][0].data;
      expect(data.reporterId).toBe(citizen.id);
      expect(data.photos.create).toHaveLength(2);
      expect(data.statusHistory.create).toMatchObject({
        toStatus: 'REPORTADA',
        changedById: citizen.id,
      });
    });

    it('rechaza más de 3 fotos sin guardar nada', async () => {
      await expect(
        service.create(dto, [file('1'), file('2'), file('3'), file('4')], citizen, meta),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('si falla la BD, borra las fotos ya subidas', async () => {
      prisma.incidencia.create.mockRejectedValue(new Error('BD caída'));
      await expect(service.create(dto, [file('a')], citizen, meta)).rejects.toThrow('BD caída');
      expect(storage.delete).toHaveBeenCalledWith(storage.put.mock.calls[0][0]);
    });

    it('un reenvío con el mismo clientId devuelve el reporte existente sin duplicarlo', async () => {
      prisma.incidencia.findUnique
        .mockResolvedValueOnce({ id: 'inc-1', reporterId: citizen.id })
        .mockResolvedValueOnce(row());

      const result = await service.create(
        { ...dto, clientId: 'dispositivo-123' },
        [file('a')],
        citizen,
        meta,
      );

      expect(result.created).toBe(false);
      expect(result.incident.number).toBe(148);
      expect(prisma.incidencia.create).not.toHaveBeenCalled();
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('no permite reutilizar el clientId de otro usuario', async () => {
      prisma.incidencia.findUnique.mockResolvedValueOnce({ id: 'inc-1', reporterId: citizen.id });
      await expect(
        service.create({ ...dto, clientId: 'dispositivo-123' }, [], otherCitizen, meta),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('detail', () => {
    it('el ciudadano ve su reporte sin notas internas ni datos de contacto', async () => {
      const detail = await service.detail('inc-1', citizen);
      expect(detail.history).toHaveLength(1);
      expect(detail.history[0].changedBy).toBeNull();
      expect(detail.reporter).toBeNull();
    });

    it('el personal ve las notas internas y quién reportó', async () => {
      const detail = await service.detail('inc-1', operator);
      expect(detail.history).toHaveLength(2);
      expect(detail.reporter).toEqual({ name: 'Luis Mamani', phone: '951000004' });
    });

    it('otro ciudadano recibe 404 (no se revela que el reporte existe)', async () => {
      await expect(service.detail('inc-1', otherCitizen)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('changeStatus', () => {
    it('rechaza transiciones no permitidas', async () => {
      await expect(
        service.changeStatus('inc-1', { status: 'RESUELTA' }, operator, meta),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('exige el motivo para descartar', async () => {
      await expect(
        service.changeStatus('inc-1', { status: 'DESCARTADA' }, operator, meta),
      ).rejects.toThrow(/motivo/);
    });

    it('exige una cuadrilla para pasar a asignada', async () => {
      await expect(
        service.changeStatus('inc-1', { status: 'ASIGNADA' }, operator, meta),
      ).rejects.toThrow(/cuadrilla/);
    });

    it('al resolver guarda la fecha, registra el historial y avisa al ciudadano', async () => {
      prisma.incidencia.findUnique.mockResolvedValue(
        row({ status: 'EN_ATENCION', crewId: 'c-1', crew: { name: 'Cuadrilla Norte' } }),
      );
      prisma.historialEstado.create.mockResolvedValue({ id: 'h-9' });

      await service.changeStatus(
        'inc-1',
        { status: 'RESUELTA', comment: 'Se cambió la tubería' },
        operator,
        meta,
      );
      await new Promise((resolve) => setImmediate(resolve));

      expect(prisma.incidencia.update.mock.calls[0][0].data).toEqual({
        status: 'RESUELTA',
        resolvedAt: expect.any(Date),
      });
      expect(prisma.historialEstado.create.mock.calls[0][0].data).toMatchObject({
        fromStatus: 'EN_ATENCION',
        toStatus: 'RESUELTA',
        changedById: operator.id,
      });
      expect(notifications.sendToUsers).toHaveBeenCalledWith(
        [{ id: citizen.id, phone: '951000004' }],
        expect.objectContaining({
          body: 'Tu reporte N.º 148 (fuga de agua) fue resuelto. ¡Gracias por avisar!',
        }),
        { dedupeKey: 'incident:inc-1:history:h-9' },
      );
    });
  });

  describe('assignCrew', () => {
    it('asignar una cuadrilla pasa el reporte a ASIGNADA y avisa al ciudadano', async () => {
      prisma.cuadrilla.findFirst.mockResolvedValue({ id: 'c-1', name: 'Cuadrilla Norte' });
      prisma.historialEstado.create.mockResolvedValue({ id: 'h-5' });

      await service.assignCrew('inc-1', 'c-1', { id: 'u-sup', role: 'SUPERVISOR' }, meta);
      await new Promise((resolve) => setImmediate(resolve));

      expect(prisma.incidencia.update.mock.calls[0][0].data).toEqual({
        crewId: 'c-1',
        status: 'ASIGNADA',
      });
      expect(notifications.sendToUsers.mock.calls[0][1].body).toBe(
        'Tu reporte N.º 148 (fuga de agua) fue asignado a Cuadrilla Norte.',
      );
    });

    it('no asigna cuadrillas inactivas', async () => {
      prisma.cuadrilla.findFirst.mockResolvedValue(null);
      await expect(
        service.assignCrew('inc-1', 'c-x', { id: 'u-sup', role: 'SUPERVISOR' }, meta),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('map', () => {
    it('redondea la ubicación (~11 m) y no incluye datos personales', async () => {
      prisma.incidencia.findMany.mockResolvedValue([
        {
          id: 'inc-1',
          number: 148,
          type: 'FUGA',
          status: 'REPORTADA',
          latitude: -15.493512,
          longitude: -70.134498,
          createdAt: new Date(),
          sector: { name: 'Centro' },
        },
      ]);
      const [point] = await service.map({});
      expect(point).toMatchObject({
        latitude: -15.4935,
        longitude: -70.1345,
        sectorName: 'Centro',
      });
      expect(point).not.toHaveProperty('description');
      expect(prisma.incidencia.findMany.mock.calls[0][0].where.status).toEqual({
        in: ['REPORTADA', 'EN_REVISION', 'ASIGNADA', 'EN_ATENCION'],
      });
    });
  });
});
