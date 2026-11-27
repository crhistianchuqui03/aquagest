import { Module } from '@nestjs/common';
import { EXTERNAL_CHANNELS } from './channels/channel';
import { WebPushChannel } from './channels/web-push.channel';
import { WhatsAppChannel } from './channels/whatsapp.channel';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController],
  providers: [
    WebPushChannel,
    WhatsAppChannel,
    // Lista de canales externos: agregar un proveedor nuevo es sumar un adaptador aquí.
    {
      provide: EXTERNAL_CHANNELS,
      inject: [WebPushChannel, WhatsAppChannel],
      useFactory: (webPush: WebPushChannel, whatsapp: WhatsAppChannel) => [webPush, whatsapp],
    },
    NotificationsService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
