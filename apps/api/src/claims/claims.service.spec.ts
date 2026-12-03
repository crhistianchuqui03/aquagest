import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { addBusinessDays, businessDaysLeft, isBusinessDay } from '@aquagest/shared';
import {
  asPrisma,
  createAuditMock,
  createConfigMock,
  createPrismaMock,
  type PrismaMock,
} from '../../test/mocks';
import type { NotificationsService } from '../notifications/notifications.service';
import type { StorageDriver } from '../storage/storage';
import { ClaimsService } from './claims.service';

jest.mock('../storage/images', () => ({
  processPhoto: jest.fn(async (buffer: Buffer) => ({
    buffer,
    mimeType: 'image/jpeg',
    sizeBytes: buffer.length,
  })),
}));

const lima = (date: string, time = '10:00') => new Date(`${date}T${time}:00-05:00`);

describe('días hábiles (Perú)', () => {
  it('no cuenta fines de semana ni feriados nacionales', () => {
    expect(isBusinessDay('2026-12-07')).toBe(true); // lunes
    expect(isBusinessDay('2026-12-05')).toBe(false); // sábado
    expect(isBusinessDay('2026-12-08')).toBe(false); // Inmaculada Concepción
    expect(isBusinessDay('2026-12-09')).toBe(false); // Batalla de Ayacucho
  });

  it('15 días hábiles desde el viernes 4 de diciembre vencen el 30, al final del día en Lima', () => {
    // Se saltan 8, 9 y 25 de diciembre y los fines de semana.
    expect(addBusinessDays(lima('2026-12-04'), 15).toISOString()).toBe('2026-12-31T04:59:59.000Z');
  });

  it('el día de presentación no cuenta, aunque sea temprano', () => {
    // Lunes 7 → el siguiente día hábil es el jueves 10 (8 y 9 son feriados).
    expect(addBusinessDays(lima('2026-12-07', '00:30'), 1).toISOString()).toBe(
      '2026-12-11T04:59:59.000Z',
    );
  });

  it('calcula los días restantes y los de retraso', () => {
    const due = addBusinessDays(lima('2026-12-04'), 15);
    expect(businessDaysLeft(lima('2026-12-04'), due)).toBe(15);
    expect(businessDaysLeft(lima('2026-12-30', '18:00'), due)).toBe(0);
    expect(businessDaysLeft(lima('2026-12-31'), due)).toBe(-1);
  });

  it('un reclamo que vence el viernes ya está atrasado el sábado', () => {
    const fridayDue = new Date('2026-12-11T23:59:59-05:00');
    expect(businessDaysLeft(lima('2026-12-12'), fridayDue)).toBe(-1);
  });

  it('acepta feriados regionales adicionales', () => {
    expect(isBusinessDay('2026-11-04', ['2026-11-04'])).toBe(false);
  });
});

const citizen = { id: 'u-ciu', role: 'CIUDADANO' as const };
const operator = { id: 'u-ope', role: 'OPERADOR' as const };
const supervisor = { id: 'u-sup', role: 'SUPERVISOR' as const };
const meta = { ip: null, userAgent: null };

function claimRow(overrides: Record<string, unknown> = {}) {
  const created = new Date('2026-12-04T15:00:00Z');
  return {
    id: 'rec-1',
    sequence: 124,
    code: 'AQG-2026-000124',
    category: 'FACTURACION',
    status: 'RECIBIDO',
    subject: 'Recibo elevado en noviembre',
    description: 'El recibo llegó por el doble de lo habitual sin cambios.',
    ownerId: citizen.id,
    supplyId: 's-1',
    sectorId: 'sec-1',
    assignedToId: null,
    dueDate: new Date('2026-12-31T04:59:59Z'),
    response: null,
    respondedAt: null,
    closedAt: null,
    createdAt: created,
    updatedAt: created,
    supply: { number: '10045872' },
    assignedTo: null,
    owner: {
      firstName: 'Luis',
      lastName: 'Mamani',
      dni: '70000004',
      phone: '951000004',
      email: 'luis@example.com',
    },
    sector: { name: 'Taparachi' },
    attachments: [],
    statusHistory: [
      {
        id: 'h-1',
        fromStatus: null,
        toStatus: 'RECIBIDO',
        comment: null,
        isInternal: false,
        createdAt: created,
        changedBy: { firstName: 'Luis', lastName: 'Mamani' },
      },
      {
        id: 'h-2',
        fromStatus: null,
        toStatus: 'RECIBIDO',
        comment: 'Revisar lectura de octubre',
        isInternal: true,
        createdAt: created,
        changedBy: { firstName: 'Rosa', lastName: 'Huanca' },
      },
    ],
    ...overrides,
  };
}

describe('ClaimsService', () => {
  let prisma: PrismaMock;
  let notifications: { sendToUsers: jest.Mock };
  let storage: { put: jest.Mock; get: jest.Mock; delete: jest.Mock };
  let service: ClaimsService;

  beforeEach(() => {
    prisma = createPrismaMock();
    notifications = { sendToUsers: jest.fn().mockResolvedValue({}) };
    storage = { put: jest.fn(), get: jest.fn(), delete: jest.fn() };
    service = new ClaimsService(
      asPrisma(prisma),
      createAuditMock(),
      notifications as unknown as NotificationsService,
      createConfigMock({
        CLAIM_RESPONSE_BUSINESS_DAYS: 15,
        CLAIM_EXTRA_HOLIDAYS: [],
        MAX_UPLOAD_MB: 5,
      }) as never,
      storage as unknown as StorageDriver,
    );
    prisma.reclamo.findUnique.mockResolvedValue(claimRow());
    prisma.usuario.findUnique.mockResolvedValue({ id: citizen.id, phone: '951000004' });
    prisma.usuario.findUniqueOrThrow.mockResolvedValue({ sectorId: 'sec-1' });
  });

  describe('create', () => {
    const dto = {
      category: 'FACTURACION' as const,
      subject: 'Recibo elevado',
      description: 'El recibo llegó por el doble de lo habitual.',
    };

    it('asigna el código AQG-AAAA-NNNNNN desde el correlativo y calcula la fecha límite', async () => {
      prisma.reclamo.create.mockResolvedValue({ sequence: 124 });

      await service.create(dto, [], citizen, meta);

      const data = prisma.reclamo.create.mock.calls[0][0].data;
      expect(data.code).toMatch(/^TMP-/);
      expect(data.dueDate).toBeInstanceOf(Date);
      expect(data.statusHistory.create).toMatchObject({ toStatus: 'RECIBIDO' });
      expect(prisma.reclamo.update.mock.calls[0][0].data.code).toMatch(/^AQG-\d{4}-000124$/);
    });

    it('guarda hasta 2 adjuntos y rechaza un tercero', async () => {
      prisma.reclamo.create.mockResolvedValue({ sequence: 125 });
      const file = { buffer: Buffer.from('foto') } as Express.Multer.File;

      await service.create(dto, [file, file], citizen, meta);
      expect(storage.put).toHaveBeenCalledTimes(2);

      await expect(service.create(dto, [file, file, file], citizen, meta)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rechaza un suministro que no es del ciudadano', async () => {
      prisma.suministro.findFirst.mockResolvedValue(null);
      await expect(
        service.create(
          { ...dto, supplyId: '7c9e6679-7425-40de-944b-e07fc1f90ae7' },
          [],
          citizen,
          meta,
        ),
      ).rejects.toThrow(/no está asociado/);
    });
  });

  describe('detail', () => {
    it('el ciudadano ve su reclamo con el plazo, sin notas internas ni datos de contacto', async () => {
      const detail = await service.detail('rec-1', citizen);
      expect(detail.history).toHaveLength(1);
      expect(detail.owner).toBeNull();
      expect(detail.assignedToName).toBeNull();
      expect(typeof detail.businessDaysLeft).toBe('number');
    });

    it('otro ciudadano recibe 404', async () => {
      await expect(
        service.detail('rec-1', { id: 'u-otro', role: 'CIUDADANO' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('el personal ve las notas internas y el contacto del ciudadano', async () => {
      const detail = await service.detail('rec-1', operator);
      expect(detail.history).toHaveLength(2);
      expect(detail.owner).toMatchObject({ dni: '70000004', phone: '951000004' });
    });

    it('marca como vencido un reclamo en trámite con la fecha pasada', async () => {
      prisma.reclamo.findUnique.mockResolvedValue(
        claimRow({ dueDate: new Date('2020-01-31T04:59:59Z') }),
      );
      const detail = await service.detail('rec-1', operator);
      expect(detail.overdue).toBe(true);
      expect(detail.businessDaysLeft).toBeLessThan(0);
    });
  });

  describe('trámite', () => {
    it('solo avanza en orden: Recibido → En revisión → En atención', async () => {
      await expect(
        service.advance('rec-1', { status: 'EN_ATENCION' }, operator, meta),
      ).rejects.toBeInstanceOf(ConflictException);
      prisma.historialEstado.create.mockResolvedValue({ id: 'h-3' });
      await service.advance(
        'rec-1',
        { status: 'EN_REVISION', comment: 'Se verificará la lectura' },
        operator,
        meta,
      );
      expect(prisma.reclamo.update.mock.calls[0][0].data).toEqual({ status: 'EN_REVISION' });
    });

    it('la respuesta formal cierra el reclamo, guarda la fecha y avisa al ciudadano', async () => {
      prisma.historialEstado.create.mockResolvedValue({ id: 'h-4' });

      await service.respond(
        'rec-1',
        { decision: 'RESUELTO', response: 'Se corrigió la lectura y se emitirá un nuevo recibo.' },
        operator,
        meta,
      );
      await new Promise((resolve) => setImmediate(resolve));

      expect(prisma.reclamo.update.mock.calls[0][0].data).toMatchObject({
        status: 'RESUELTO',
        response: 'Se corrigió la lectura y se emitirá un nuevo recibo.',
        respondedAt: expect.any(Date),
        closedAt: expect.any(Date),
      });
      expect(notifications.sendToUsers).toHaveBeenCalledWith(
        [{ id: citizen.id, phone: '951000004' }],
        expect.objectContaining({
          body: 'Tu reclamo AQG-2026-000124 fue resuelto. Revisa la respuesta de SEDA.',
          url: '/app/reclamos/rec-1',
        }),
        { dedupeKey: 'claim:rec-1:history:h-4' },
      );
    });

    it('no responde dos veces un reclamo cerrado', async () => {
      prisma.reclamo.findUnique.mockResolvedValue(claimRow({ status: 'RECHAZADO' }));
      await expect(
        service.respond(
          'rec-1',
          { decision: 'RESUELTO', response: 'Texto de respuesta suficiente.' },
          operator,
          meta,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('solo asigna personal activo de SEDA y le avisa', async () => {
      prisma.usuario.findFirst.mockResolvedValueOnce(null);
      await expect(service.assign('rec-1', 'u-ciu', supervisor, meta)).rejects.toThrow(
        /personal activo/,
      );

      prisma.usuario.findFirst.mockResolvedValueOnce({
        id: operator.id,
        firstName: 'Rosa',
        lastName: 'Huanca',
        phone: '951000003',
      });
      await service.assign('rec-1', operator.id, supervisor, meta);
      await new Promise((resolve) => setImmediate(resolve));

      expect(prisma.reclamo.update.mock.calls[0][0].data).toEqual({ assignedToId: operator.id });
      expect(prisma.historialEstado.create.mock.calls[0][0].data).toMatchObject({
        isInternal: true,
        comment: 'Asignado a Rosa Huanca',
      });
      expect(notifications.sendToUsers.mock.calls[0][1].title).toBe('Reclamo asignado');
    });
  });

  it('el filtro de vencidos busca reclamos en trámite con la fecha límite pasada', async () => {
    prisma.reclamo.findMany.mockResolvedValue([]);
    prisma.reclamo.count.mockResolvedValue(0);
    await service.list({ page: 1, pageSize: 20, overdue: true }, operator);
    const query = prisma.reclamo.findMany.mock.calls[0][0];
    expect(query.where).toMatchObject({
      status: { in: ['RECIBIDO', 'EN_REVISION', 'EN_ATENCION'] },
      dueDate: { lt: expect.any(Date) },
    });
    expect(query.orderBy).toEqual({ dueDate: 'asc' });
  });
});
