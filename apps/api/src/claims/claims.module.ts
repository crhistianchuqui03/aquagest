import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { ClaimsController } from './claims.controller';
import { ClaimsService } from './claims.service';
import { SuppliesController, SuppliesService } from './supplies';

@Module({
  imports: [NotificationsModule],
  controllers: [ClaimsController, SuppliesController],
  providers: [ClaimsService, SuppliesService],
})
export class ClaimsModule {}
