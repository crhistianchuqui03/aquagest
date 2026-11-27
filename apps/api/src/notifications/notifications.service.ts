import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { NotificationChannel, NotificationStatus, Prisma } from '@prisma/client';
import type { NotificationItem, Paginated, PushConfig } from '@aquagest/shared';
import { chunk, runWithConcurrency } from '../common/concurrency';
import { paginated, toSkipTake, type PaginationQueryDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import {
  EXTERNAL_CHANNELS,
  type ExternalChannel,
  type NotificationMessage,
  type Recipient,
} from './channels/channel';
import { WebPushChannel } from './channels/web-push.channel';
import type { PushSubscriptionDto } from './dto/notifications.dto';

export interface SendOptions {
  /** Identifica el evento: el mismo aviso nunca se entrega dos veces por canal. */
  dedupeKey: string;
  outageId?: string;
}

export interface SendStats {
  recipients: number;
  inApp: number;
  external: Partial<Record<NotificationChannel, { sent: number; failed: number }>>;
}

const BATCH_SIZE = 200;
const EXTERNAL_CONCURRENCY = 10;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly webPush: WebPushChannel,
    @Inject(EXTERNAL_CHANNELS) private readonly channels: ExternalChannel[],
  ) {}

  /**
   * Entrega un aviso a muchos usuarios: siempre en la bandeja de la app y,
   * además, por cada canal externo habilitado que alcance al usuario.
   * Es idempotente: se puede reintentar con el mismo dedupeKey.
   */
  async sendToUsers(
    recipients: Recipient[],
    message: NotificationMessage,
    options: SendOptions,
  ): Promise<SendStats> {
    const stats: SendStats = { recipients: recipients.length, inApp: 0, external: {} };
    const base = {
      title: message.title.slice(0, 150),
      body: message.body,
      data: message.url ? { url: message.url } : Prisma.DbNull,
      outageId: options.outageId ?? null,
      dedupeKey: options.dedupeKey,
    };

    for (const batch of chunk(recipients, BATCH_SIZE)) {
      const now = new Date();
      const inApp = await this.prisma.notificacion.createMany({
        data: batch.map((r) => ({
          ...base,
          userId: r.id,
          channel: NotificationChannel.IN_APP,
          status: NotificationStatus.ENVIADA,
          sentAt: now,
        })),
        skipDuplicates: true,
      });
      stats.inApp += inApp.count;

      for (const channel of this.channels.filter((c) => c.isEnabled())) {
        const counters = (stats.external[channel.channel] ??= { sent: 0, failed: 0 });
        const reachable = await channel.reachable(batch);
        await runWithConcurrency(reachable, EXTERNAL_CONCURRENCY, async (recipient) => {
          const claimed = await this.claim(recipient.id, channel.channel, base);
          if (!claimed) return;
          const result = await channel.send(recipient, message).catch((error: unknown) => ({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          }));
          await this.prisma.notificacion.update({
            where: { id: claimed },
            data: result.ok
              ? { status: NotificationStatus.ENVIADA, sentAt: new Date() }
              : { status: NotificationStatus.FALLIDA, error: result.error?.slice(0, 500) },
          });
          if (result.ok) counters.sent++;
          else counters.failed++;
        });
      }
    }

    this.logger.log(
      `Aviso "${options.dedupeKey}": ${stats.recipients} destinatarios, ${stats.inApp} en la app, ` +
        `externos ${JSON.stringify(stats.external)}`,
    );
    return stats;
  }

  /**
   * Reserva la entrega creando la fila PENDIENTE. Si ya existía (otro proceso
   * o un reintento), devuelve null y no se envía de nuevo.
   */
  private async claim(
    userId: string,
    channel: NotificationChannel,
    base: Omit<Prisma.NotificacionUncheckedCreateInput, 'userId' | 'channel'>,
  ): Promise<string | null> {
    try {
      const row = await this.prisma.notificacion.create({
        data: { ...base, userId, channel, status: NotificationStatus.PENDIENTE },
        select: { id: true },
      });
      return row.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return null;
      }
      throw error;
    }
  }

  // --------------------------- Bandeja del usuario ---------------------------

  async listMine(
    userId: string,
    query: PaginationQueryDto & { unreadOnly?: boolean },
  ): Promise<Paginated<NotificationItem>> {
    const where: Prisma.NotificacionWhereInput = {
      userId,
      channel: NotificationChannel.IN_APP,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.notificacion.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.notificacion.count({ where }),
    ]);
    return paginated(rows.map(toNotificationItem), total, query);
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.notificacion.count({
      where: { userId, channel: NotificationChannel.IN_APP, readAt: null },
    });
  }

  async markRead(userId: string, id: string): Promise<void> {
    const result = await this.prisma.notificacion.updateMany({
      where: { id, userId, channel: NotificationChannel.IN_APP },
      data: { readAt: new Date(), status: NotificationStatus.LEIDA },
    });
    if (result.count === 0) throw new NotFoundException('Aviso no encontrado');
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notificacion.updateMany({
      where: { userId, channel: NotificationChannel.IN_APP, readAt: null },
      data: { readAt: new Date(), status: NotificationStatus.LEIDA },
    });
  }

  // ------------------------------- Web Push ---------------------------------

  pushConfig(): PushConfig {
    const publicKey = this.webPush.getPublicKey();
    return { enabled: publicKey !== null, publicKey };
  }

  /** Registra el dispositivo; si ya estaba con otra cuenta, pasa a la actual. */
  async subscribe(
    userId: string,
    dto: PushSubscriptionDto,
    userAgent: string | null,
  ): Promise<void> {
    const data = { userId, p256dh: dto.keys.p256dh, auth: dto.keys.auth, userAgent };
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      update: data,
      create: { ...data, endpoint: dto.endpoint },
    });
  }

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  async sendTest(userId: string): Promise<SendStats> {
    const user = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, phone: true },
    });
    return this.sendToUsers(
      [user],
      {
        title: 'Avisos activados',
        body: 'Así te avisaremos de los cortes de agua en tu sector.',
        url: '/app/avisos',
      },
      { dedupeKey: `test:${Date.now()}` },
    );
  }
}

function toNotificationItem(row: {
  id: string;
  title: string;
  body: string;
  data: Prisma.JsonValue;
  outageId: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationItem {
  const data = row.data as { url?: unknown } | null;
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    url: typeof data?.url === 'string' ? data.url : null,
    outageId: row.outageId,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
