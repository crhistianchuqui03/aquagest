import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { CrewsController, CrewsService } from './crews';
import { IncidentsController } from './incidents.controller';
import { IncidentsService } from './incidents.service';

@Module({
  imports: [NotificationsModule],
  controllers: [IncidentsController, CrewsController],
  providers: [IncidentsService, CrewsService],
})
export class IncidentsModule {}
