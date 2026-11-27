import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  STAFF_ROLES,
  type Paginated,
  type ScheduleItem,
  type SectorDetail,
  type SectorFeatureCollection,
  type SectorOption,
} from '@aquagest/shared';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Public, Roles } from '../common/decorators';
import {
  CreateSectorDto,
  ListSectorsQueryDto,
  LocateQueryDto,
  ReplaceSchedulesDto,
  UpdateSectorDto,
} from './dto/sectors.dto';
import { SectorsService } from './sectors.service';

@ApiTags('Sectores')
@Controller('sectors')
export class SectorsController {
  constructor(private readonly sectors: SectorsService) {}

  @Public()
  @Get('options')
  @ApiOperation({ summary: 'Sectores activos para listas desplegables (público)' })
  options(): Promise<SectorOption[]> {
    return this.sectors.options();
  }

  @Public()
  @Get('geojson')
  @ApiOperation({ summary: 'Polígonos de los sectores activos como GeoJSON (público)' })
  geojson(): Promise<SectorFeatureCollection> {
    return this.sectors.featureCollection();
  }

  @Public()
  @Get('locate')
  @ApiOperation({ summary: 'Sector que contiene un punto GPS (público)' })
  async locate(@Query() query: LocateQueryDto): Promise<{ sector: SectorOption | null }> {
    return { sector: await this.sectors.locate(query.lat, query.lng) };
  }

  @Get()
  @ApiBearerAuth()
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Listado de sectores con polígono y horarios (personal)' })
  list(@Query() query: ListSectorsQueryDto): Promise<Paginated<SectorDetail>> {
    return this.sectors.list(query);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un sector con su horario semanal (público)' })
  detail(@Param('id', new ParseUUIDPipe()) id: string): Promise<SectorDetail> {
    return this.sectors.detail(id);
  }

  @Post()
  @ApiBearerAuth()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crea un sector con su polígono GeoJSON (ADMIN)' })
  create(
    @Body() dto: CreateSectorDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<SectorDetail> {
    return this.sectors.create(dto, actor, getRequestMeta(req));
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Edita datos o polígono de un sector (ADMIN)' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSectorDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<SectorDetail> {
    return this.sectors.update(id, dto, actor, getRequestMeta(req));
  }

  @Put(':id/schedules')
  @ApiBearerAuth()
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({ summary: 'Reemplaza el horario semanal de abastecimiento (ADMIN, SUPERVISOR)' })
  replaceSchedules(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReplaceSchedulesDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<ScheduleItem[]> {
    return this.sectors.replaceSchedules(id, dto.items, actor, getRequestMeta(req));
  }
}
