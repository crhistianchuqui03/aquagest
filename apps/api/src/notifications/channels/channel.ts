import type { NotificationChannel } from '@prisma/client';

/** Contenido de un aviso, independiente del canal. */
export interface NotificationMessage {
  title: string;
  body: string;
  /** Ruta de la web a la que lleva el aviso (p. ej. /app/cortes). */
  url?: string;
}

/** Destinatario con los datos de contacto que pueden necesitar los canales. */
export interface Recipient {
  id: string;
  phone: string;
}

export interface DeliveryResult {
  ok: boolean;
  error?: string;
}

/**
 * Canal de entrega externo (Web Push, WhatsApp…). Cada canal es un adaptador:
 * para integrar un proveedor real basta con implementar esta interfaz.
 */
export interface ExternalChannel {
  readonly channel: NotificationChannel;
  isEnabled(): boolean;
  /** Filtra los destinatarios que este canal puede alcanzar. */
  reachable(recipients: Recipient[]): Promise<Recipient[]>;
  send(recipient: Recipient, message: NotificationMessage): Promise<DeliveryResult>;
}

export const EXTERNAL_CHANNELS = Symbol('EXTERNAL_CHANNELS');
