import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { OutageNotifier } from './outage-notifier.service';
import { OutagesController } from './outages.controller';
import { OutagesScheduler } from './outages.scheduler';
import { OutagesService } from './outages.service';

@Module({
  imports: [NotificationsModule],
  controllers: [OutagesController],
  providers: [OutagesService, OutageNotifier, OutagesScheduler],
})
export class OutagesModule {}
