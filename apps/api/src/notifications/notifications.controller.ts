import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { NotificationItem, Paginated, PushConfig } from '@aquagest/shared';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Public } from '../common/decorators';
import {
  ListNotificationsQueryDto,
  PushSubscriptionDto,
  PushUnsubscribeDto,
} from './dto/notifications.dto';
import { NotificationsService, type SendStats } from './notifications.service';

@ApiTags('Notificaciones')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Mis avisos (bandeja de la app), del más reciente al más antiguo' })
  list(
    @CurrentUser() user: RequestUser,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<Paginated<NotificationItem>> {
    return this.notifications.listMine(user.id, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Cantidad de avisos sin leer' })
  async unreadCount(@CurrentUser() user: RequestUser): Promise<{ count: number }> {
    return { count: await this.notifications.unreadCount(user.id) };
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Marca un aviso como leído' })
  markRead(
    @CurrentUser() user: RequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.notifications.markRead(user.id, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Marca todos mis avisos como leídos' })
  markAllRead(@CurrentUser() user: RequestUser): Promise<void> {
    return this.notifications.markAllRead(user.id);
  }

  @Public()
  @Get('push/config')
  @ApiOperation({ summary: 'Clave pública VAPID para suscribirse a Web Push' })
  pushConfig(): PushConfig {
    return this.notifications.pushConfig();
  }

  @Post('push/subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Registra este dispositivo para recibir avisos push' })
  subscribe(
    @CurrentUser() user: RequestUser,
    @Body() dto: PushSubscriptionDto,
    @Req() req: Request,
  ): Promise<void> {
    return this.notifications.subscribe(user.id, dto, getRequestMeta(req).userAgent);
  }

  @Delete('push/subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Deja de recibir avisos push en este dispositivo' })
  unsubscribe(@CurrentUser() user: RequestUser, @Body() dto: PushUnsubscribeDto): Promise<void> {
    return this.notifications.unsubscribe(user.id, dto.endpoint);
  }

  @Post('push/test')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: 'Envía un aviso de prueba a mis dispositivos' })
  sendTest(@CurrentUser() user: RequestUser): Promise<SendStats> {
    return this.notifications.sendTest(user.id);
  }
}
