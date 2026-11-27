import { Prisma } from '@prisma/client';
import { asPrisma, createPrismaMock, type PrismaMock } from '../../test/mocks';
import type { ExternalChannel } from './channels/channel';
import type { WebPushChannel } from './channels/web-push.channel';
import { NotificationsService } from './notifications.service';

const message = {
  title: 'Corte de agua en Centro',
  body: 'Mañana de 08:00 a 12:00',
  url: '/app/cortes',
};
const recipients = [
  { id: 'u-1', phone: '951000001' },
  { id: 'u-2', phone: '951000002' },
];

function fakeChannel(overrides: Partial<ExternalChannel> = {}) {
  return {
    channel: 'WEB_PUSH',
    isEnabled: jest.fn(() => true),
    reachable: jest.fn(async (r) => r),
    send: jest.fn(async () => ({ ok: true })),
    ...overrides,
  } as unknown as ExternalChannel & { send: jest.Mock; reachable: jest.Mock };
}

describe('NotificationsService.sendToUsers', () => {
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.notificacion.createMany.mockResolvedValue({ count: 2 });
    prisma.notificacion.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: `n-${data.userId}` }),
    );
  });

  const build = (channels: ExternalChannel[]) =>
    new NotificationsService(asPrisma(prisma), {} as WebPushChannel, channels);

  it('siempre deja el aviso en la bandeja de la app, sin duplicados', async () => {
    const stats = await build([]).sendToUsers(recipients, message, {
      dedupeKey: 'outage:c-1:x',
      outageId: 'c-1',
    });

    const call = prisma.notificacion.createMany.mock.calls[0][0];
    expect(call.skipDuplicates).toBe(true);
    expect(call.data).toHaveLength(2);
    expect(call.data[0]).toMatchObject({
      userId: 'u-1',
      channel: 'IN_APP',
      status: 'ENVIADA',
      dedupeKey: 'outage:c-1:x',
      outageId: 'c-1',
      data: { url: '/app/cortes' },
    });
    expect(stats.inApp).toBe(2);
  });

  it('envía por los canales externos y registra el resultado', async () => {
    const push = fakeChannel();
    const stats = await build([push]).sendToUsers(recipients, message, { dedupeKey: 'k' });

    expect(push.send).toHaveBeenCalledTimes(2);
    expect(prisma.notificacion.update).toHaveBeenCalledWith({
      where: { id: 'n-u-1' },
      data: { status: 'ENVIADA', sentAt: expect.any(Date) },
    });
    expect(stats.external.WEB_PUSH).toEqual({ sent: 2, failed: 0 });
  });

  it('no reenvía si el aviso ya se había reservado (reintento o envío simultáneo)', async () => {
    const push = fakeChannel();
    const duplicate = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
    });
    prisma.notificacion.create.mockRejectedValueOnce(duplicate);

    await build([push]).sendToUsers(recipients, message, { dedupeKey: 'k' });

    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledWith(recipients[1], message);
  });

  it('marca como fallido cuando el canal no entrega', async () => {
    const push = fakeChannel({ send: jest.fn(async () => ({ ok: false, error: 'Gone' })) });
    const stats = await build([push]).sendToUsers([recipients[0]], message, { dedupeKey: 'k' });

    expect(prisma.notificacion.update).toHaveBeenCalledWith({
      where: { id: 'n-u-1' },
      data: { status: 'FALLIDA', error: 'Gone' },
    });
    expect(stats.external.WEB_PUSH).toEqual({ sent: 0, failed: 1 });
  });

  it('omite canales deshabilitados y usuarios que el canal no alcanza', async () => {
    const disabled = fakeChannel({ isEnabled: jest.fn(() => false) });
    const partial = fakeChannel({
      channel: 'WHATSAPP',
      reachable: jest.fn(async () => [recipients[0]]),
    } as never);

    await build([disabled, partial]).sendToUsers(recipients, message, { dedupeKey: 'k' });

    expect(disabled.send).not.toHaveBeenCalled();
    expect(partial.send).toHaveBeenCalledTimes(1);
  });
});
