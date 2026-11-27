import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel } from '@prisma/client';
import type { Env } from '../../config/env';
import type { DeliveryResult, ExternalChannel, NotificationMessage, Recipient } from './channel';

/**
 * Adaptador SIMULADO de WhatsApp Business. No envía nada: registra en el log
 * el mensaje que se enviaría. Para producción, reemplazar `send` por una
 * llamada a la API de WhatsApp Cloud (plantillas aprobadas por Meta).
 */
@Injectable()
export class WhatsAppChannel implements ExternalChannel {
  readonly channel = NotificationChannel.WHATSAPP;
  private readonly logger = new Logger('WhatsAppSimulado');

  constructor(private readonly config: ConfigService<Env, true>) {}

  isEnabled(): boolean {
    return this.config.get('WHATSAPP_ENABLED', { infer: true });
  }

  async reachable(recipients: Recipient[]): Promise<Recipient[]> {
    return recipients.filter((r) => /^9\d{8}$/.test(r.phone));
  }

  async send(recipient: Recipient, message: NotificationMessage): Promise<DeliveryResult> {
    const masked = `+51 ${recipient.phone.slice(0, 3)}***${recipient.phone.slice(-2)}`;
    this.logger.log(`→ ${masked}: ${message.title} — ${message.body}`);
    return { ok: true };
  }
}
