import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel } from '@prisma/client';
import webpush, { WebPushError } from 'web-push';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../../settings/settings.service';
import type { DeliveryResult, ExternalChannel, NotificationMessage, Recipient } from './channel';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

const VAPID_SETTING = 'webpush.vapid';
/** El aviso se descarta si el dispositivo no se conecta en 48 h. */
const PUSH_TTL_SECONDS = 48 * 60 * 60;

/**
 * Web Push estándar (VAPID). Funciona con Chrome, Edge, Firefox y Safari sin
 * servicios de pago. Las claves vienen del entorno o se generan una vez.
 */
@Injectable()
export class WebPushChannel implements ExternalChannel, OnModuleInit {
  readonly channel = NotificationChannel.WEB_PUSH;
  private readonly logger = new Logger(WebPushChannel.name);
  private publicKey: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    const fromEnv = this.config.get('VAPID_PUBLIC_KEY', { infer: true });
    const privateFromEnv = this.config.get('VAPID_PRIVATE_KEY', { infer: true });
    const keys: VapidKeys =
      fromEnv && privateFromEnv
        ? { publicKey: fromEnv, privateKey: privateFromEnv }
        : await this.settings.getOrCreate<VapidKeys & Record<string, string>>(VAPID_SETTING, () => {
            this.logger.log('Generando claves VAPID para Web Push (se guardan en la BD)');
            const { publicKey, privateKey } = webpush.generateVAPIDKeys();
            return { publicKey, privateKey };
          });
    webpush.setVapidDetails(
      this.config.get('VAPID_SUBJECT', { infer: true }),
      keys.publicKey,
      keys.privateKey,
    );
    this.publicKey = keys.publicKey;
  }

  getPublicKey(): string | null {
    return this.publicKey;
  }

  isEnabled(): boolean {
    return this.publicKey !== null;
  }

  async reachable(recipients: Recipient[]): Promise<Recipient[]> {
    const withSubscription = await this.prisma.pushSubscription.findMany({
      where: { userId: { in: recipients.map((r) => r.id) } },
      select: { userId: true },
      distinct: ['userId'],
    });
    const ids = new Set(withSubscription.map((s) => s.userId));
    return recipients.filter((r) => ids.has(r.id));
  }

  /** Envía a todos los dispositivos del usuario; basta con que uno lo reciba. */
  async send(recipient: Recipient, message: NotificationMessage): Promise<DeliveryResult> {
    const subscriptions = await this.prisma.pushSubscription.findMany({
      where: { userId: recipient.id },
    });
    const payload = JSON.stringify(message);
    const results = await Promise.allSettled(
      subscriptions.map((s) =>
        webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: PUSH_TTL_SECONDS, urgency: 'high' },
        ),
      ),
    );

    const expired: string[] = [];
    const errors: string[] = [];
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') return;
      const error = result.reason as unknown;
      // 404/410: la suscripción ya no existe (el usuario la revocó o reinstaló).
      if (error instanceof WebPushError && [404, 410].includes(error.statusCode)) {
        expired.push(subscriptions[i].id);
      } else {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    });

    if (expired.length) {
      await this.prisma.pushSubscription.deleteMany({ where: { id: { in: expired } } });
    }
    const delivered = results.some((r) => r.status === 'fulfilled');
    if (delivered) {
      await this.prisma.pushSubscription.updateMany({
        where: { userId: recipient.id },
        data: { lastUsedAt: new Date() },
      });
    }
    return delivered ? { ok: true } : { ok: false, error: errors[0] ?? 'Suscripciones vencidas' };
  }
}
