import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { STAFF_ROLES, type Outage, type Paginated } from '@aquagest/shared';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Public, Roles } from '../common/decorators';
import {
  CancelOutageDto,
  CreateOutageDto,
  ListOutagesQueryDto,
  UpdateOutageDto,
} from './dto/outages.dto';
import { OutagesService, type DeliveryStats } from './outages.service';

const PLANNERS = ['SUPERVISOR', 'ADMIN'] as const;

@ApiTags('Cortes programados')
@Controller('outages')
export class OutagesController {
  constructor(private readonly outages: OutagesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Cortes con filtros por sector, estado y fechas (público)' })
  list(@Query() query: ListOutagesQueryDto): Promise<Paginated<Outage>> {
    return this.outages.list(query);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un corte (público)' })
  get(@Param('id', new ParseUUIDPipe()) id: string): Promise<Outage> {
    return this.outages.get(id);
  }

  @Get(':id/delivery')
  @ApiBearerAuth()
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Avisos enviados del corte por canal y estado (personal)' })
  delivery(@Param('id', new ParseUUIDPipe()) id: string): Promise<DeliveryStats> {
    return this.outages.deliveryStats(id);
  }

  @Post()
  @ApiBearerAuth()
  @Roles(...PLANNERS)
  @ApiOperation({
    summary: 'Programa un corte y avisa al sector (SUPERVISOR, ADMIN)',
    description:
      'Exige 48 h de anticipación (Sunass) salvo que se marque isEmergency. Los avisos se envían en segundo plano.',
  })
  create(
    @Body() dto: CreateOutageDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<Outage> {
    return this.outages.create(dto, actor, getRequestMeta(req));
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles(...PLANNERS)
  @ApiOperation({
    summary: 'Reprograma o corrige un corte; si cambia el horario se vuelve a avisar',
  })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateOutageDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<Outage> {
    return this.outages.update(id, dto, actor, getRequestMeta(req));
  }

  @Post(':id/cancel')
  @ApiBearerAuth()
  @Roles(...PLANNERS)
  @ApiOperation({ summary: 'Cancela un corte y avisa la cancelación' })
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelOutageDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<Outage> {
    return this.outages.cancel(id, dto, actor, getRequestMeta(req));
  }
}
