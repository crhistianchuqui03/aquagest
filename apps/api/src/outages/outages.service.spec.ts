import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  asPrisma,
  createAuditMock,
  createConfigMock,
  createPrismaMock,
  type PrismaMock,
} from '../../test/mocks';
import type { NotificationsService } from '../notifications/notifications.service';
import { OutageNotifier } from './outage-notifier.service';
import { OutagesScheduler } from './outages.scheduler';
import { OutagesService } from './outages.service';

const HOUR = 60 * 60 * 1000;
const actor = { id: 'sup-1', role: 'SUPERVISOR' as const };
const meta = { ip: null, userAgent: null };
const iso = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();

function outageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c-1',
    sectorId: 's-1',
    startsAt: new Date(Date.now() + 72 * HOUR),
    endsAt: new Date(Date.now() + 80 * HOUR),
    reason: 'Mantenimiento',
    status: 'PROGRAMADO',
    isEmergency: false,
    cancelReason: null,
    notifiedAt: null,
    createdById: actor.id,
    createdAt: new Date(),
    updatedAt: new Date(),
    sector: { name: 'Taparachi' },
    ...overrides,
  };
}

describe('OutagesService', () => {
  let prisma: PrismaMock;
  let notifier: { dispatchInBackground: jest.Mock };
  let service: OutagesService;

  beforeEach(() => {
    prisma = createPrismaMock();
    notifier = { dispatchInBackground: jest.fn() };
    service = new OutagesService(
      asPrisma(prisma),
      createAuditMock(),
      notifier as unknown as OutageNotifier,
      createConfigMock() as never,
    );
    prisma.sector.findFirst.mockResolvedValue({ id: 's-1' });
    prisma.corteProgramado.create.mockImplementation(({ data }) =>
      Promise.resolve(outageRow({ ...data, id: 'c-new' })),
    );
  });

  it('programa un corte con 48 h de anticipación y dispara los avisos', async () => {
    const outage = await service.create(
      { sectorId: 's-1', startsAt: iso(50), endsAt: iso(58), reason: 'Cambio de válvulas' },
      actor,
      meta,
    );
    expect(outage).toMatchObject({ id: 'c-new', sectorName: 'Taparachi', isEmergency: false });
    expect(notifier.dispatchInBackground).toHaveBeenCalledWith('c-new', 'SCHEDULED');
  });

  it('rechaza un corte programado sin la anticipación de Sunass', async () => {
    await expect(
      service.create(
        { sectorId: 's-1', startsAt: iso(5), endsAt: iso(9), reason: 'Urgente' },
        actor,
        meta,
      ),
    ).rejects.toThrow(/48 horas/);
    expect(prisma.corteProgramado.create).not.toHaveBeenCalled();
  });

  it('acepta el mismo corte si se marca como emergencia', async () => {
    await service.create(
      {
        sectorId: 's-1',
        startsAt: iso(1),
        endsAt: iso(5),
        reason: 'Rotura de matriz',
        isEmergency: true,
      },
      actor,
      meta,
    );
    expect(prisma.corteProgramado.create.mock.calls[0][0].data.isEmergency).toBe(true);
  });

  it('rechaza sectores inexistentes o desactivados', async () => {
    prisma.sector.findFirst.mockResolvedValue(null);
    await expect(
      service.create(
        { sectorId: 's-x', startsAt: iso(50), endsAt: iso(58), reason: 'Mantenimiento' },
        actor,
        meta,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('al reprogramar vuelve a avisar y reinicia notifiedAt', async () => {
    prisma.corteProgramado.findUnique.mockResolvedValue(outageRow({ notifiedAt: new Date() }));
    prisma.corteProgramado.update.mockImplementation(({ data }) =>
      Promise.resolve(outageRow(data)),
    );

    await service.update('c-1', { startsAt: iso(96), endsAt: iso(100) }, actor, meta);

    expect(prisma.corteProgramado.update.mock.calls[0][0].data.notifiedAt).toBeNull();
    expect(notifier.dispatchInBackground).toHaveBeenCalledWith('c-1', 'RESCHEDULED');
  });

  it('cambiar solo el motivo no reenvía avisos', async () => {
    prisma.corteProgramado.findUnique.mockResolvedValue(outageRow());
    prisma.corteProgramado.update.mockImplementation(({ data }) =>
      Promise.resolve(outageRow(data)),
    );

    await service.update('c-1', { reason: 'Mantenimiento preventivo' }, actor, meta);

    expect(notifier.dispatchInBackground).not.toHaveBeenCalled();
  });

  it('un corte en curso solo admite cambiar la hora de fin', async () => {
    prisma.corteProgramado.findUnique.mockResolvedValue(
      outageRow({
        status: 'EN_CURSO',
        startsAt: new Date(Date.now() - HOUR),
        endsAt: new Date(Date.now() + HOUR),
      }),
    );
    await expect(service.update('c-1', { startsAt: iso(2) }, actor, meta)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('avisa la cancelación solo si el corte ya se había anunciado', async () => {
    prisma.corteProgramado.update.mockImplementation(({ data }) =>
      Promise.resolve(outageRow(data)),
    );

    prisma.corteProgramado.findUnique.mockResolvedValueOnce(outageRow({ notifiedAt: null }));
    await service.cancel('c-1', { reason: 'Se postergó la obra' }, actor, meta);
    expect(notifier.dispatchInBackground).not.toHaveBeenCalled();

    prisma.corteProgramado.findUnique.mockResolvedValueOnce(outageRow({ notifiedAt: new Date() }));
    await service.cancel('c-1', { reason: 'Se postergó la obra' }, actor, meta);
    expect(notifier.dispatchInBackground).toHaveBeenCalledWith('c-1', 'CANCELLED');
  });

  it('no permite cancelar un corte ya finalizado', async () => {
    prisma.corteProgramado.findUnique.mockResolvedValue(outageRow({ status: 'FINALIZADO' }));
    await expect(service.cancel('c-1', { reason: 'Error' }, actor, meta)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('OutageNotifier', () => {
  it('avisa a quienes viven en el sector o tienen un suministro allí y marca notifiedAt', async () => {
    const prisma = createPrismaMock();
    const notifications = { sendToUsers: jest.fn().mockResolvedValue({ recipients: 2 }) };
    const row = outageRow();
    prisma.corteProgramado.findUnique.mockResolvedValue(row);
    prisma.usuario.findMany.mockResolvedValue([{ id: 'u-1', phone: '951000001' }]);

    await new OutageNotifier(
      asPrisma(prisma),
      notifications as unknown as NotificationsService,
    ).dispatch('c-1', 'SCHEDULED');

    expect(prisma.usuario.findMany.mock.calls[0][0].where).toEqual({
      isActive: true,
      OR: [{ sectorId: 's-1' }, { supplies: { some: { sectorId: 's-1' } } }],
    });
    expect(notifications.sendToUsers).toHaveBeenCalledWith(
      [{ id: 'u-1', phone: '951000001' }],
      expect.objectContaining({ title: 'Corte de agua en Taparachi' }),
      {
        dedupeKey: `outage:c-1:${row.startsAt.getTime()}-${row.endsAt.getTime()}`,
        outageId: 'c-1',
      },
    );
    expect(prisma.corteProgramado.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', startsAt: row.startsAt, endsAt: row.endsAt },
      data: { notifiedAt: expect.any(Date) },
    });
  });

  it('no anuncia un corte que ya fue cancelado', async () => {
    const prisma = createPrismaMock();
    const notifications = { sendToUsers: jest.fn() };
    prisma.corteProgramado.findUnique.mockResolvedValue(outageRow({ status: 'CANCELADO' }));

    await new OutageNotifier(
      asPrisma(prisma),
      notifications as unknown as NotificationsService,
    ).dispatch('c-1', 'SCHEDULED');
    expect(notifications.sendToUsers).not.toHaveBeenCalled();
  });
});

describe('OutagesScheduler', () => {
  it('pasa cortes a en curso / finalizado y reintenta los avisos pendientes', async () => {
    const prisma = createPrismaMock();
    const notifier = { dispatch: jest.fn() };
    prisma.corteProgramado.updateMany.mockResolvedValue({ count: 1 });
    prisma.corteProgramado.findMany.mockResolvedValue([{ id: 'c-9' }]);

    await new OutagesScheduler(
      asPrisma(prisma),
      notifier as unknown as OutageNotifier,
      createConfigMock() as never,
    ).tick();

    const statuses = prisma.corteProgramado.updateMany.mock.calls.map((c) => c[0].data.status);
    expect(statuses).toEqual(['FINALIZADO', 'EN_CURSO']);
    expect(notifier.dispatch).toHaveBeenCalledWith('c-9', 'SCHEDULED');
  });
});
