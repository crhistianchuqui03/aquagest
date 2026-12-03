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
  Res,
  StreamableFile,
  UploadedFiles,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  BUSINESS_DEFAULTS,
  STAFF_ROLES,
  type IncidentDetail,
  type IncidentMapPoint,
  type IncidentSummary,
  type Paginated,
} from '@aquagest/shared';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { PaginationQueryDto } from '../common/pagination';
import {
  AssignCrewDto,
  ChangeStatusDto,
  CreateIncidentDto,
  InternalCommentDto,
  ListIncidentsQueryDto,
  MapQueryDto,
} from './dto/incidents.dto';
import { IncidentsService, MAX_PHOTOS } from './incidents.service';
import { UploadErrorsFilter } from './upload-errors.filter';

const MAX_MB = BUSINESS_DEFAULTS.maxUploadMb;

@ApiTags('Incidencias')
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidents: IncidentsService) {}

  @Post()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Reporta una incidencia con hasta 3 fotos (multipart: campos + "photos")',
    description:
      'Las fotos se validan por contenido, se reducen a 1600 px y se guardan sin metadatos. Si se repite el mismo clientId, devuelve el reporte ya creado.',
  })
  @UseFilters(new UploadErrorsFilter(MAX_MB, MAX_PHOTOS))
  @UseInterceptors(
    FilesInterceptor('photos', MAX_PHOTOS, {
      limits: { fileSize: MAX_MB * 1024 * 1024, files: MAX_PHOTOS, fields: 10 },
    }),
  )
  async create(
    @Body() dto: CreateIncidentDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<IncidentDetail> {
    const { incident, created } = await this.incidents.create(
      dto,
      files ?? [],
      actor,
      getRequestMeta(req),
    );
    res.status(created ? 201 : 200);
    return incident;
  }

  @Public()
  @Get('map')
  @ApiOperation({
    summary: 'Mapa público: incidencias abiertas o resueltas (sin fotos ni datos personales)',
  })
  map(@Query() query: MapQueryDto): Promise<IncidentMapPoint[]> {
    return this.incidents.map(query);
  }

  @Get('mine')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mis reportes' })
  mine(
    @CurrentUser() user: RequestUser,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<IncidentSummary>> {
    return this.incidents.listMine(user.id, query);
  }

  @Get()
  @ApiBearerAuth()
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Bandeja de incidencias con filtros (personal)' })
  list(@Query() query: ListIncidentsQueryDto): Promise<Paginated<IncidentSummary>> {
    return this.incidents.list(query);
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Detalle: el ciudadano ve el suyo sin notas internas; el personal ve todo',
  })
  detail(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<IncidentDetail> {
    return this.incidents.detail(id, user);
  }

  @Get(':id/photos/:photoId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Foto de la incidencia (solo quien reportó y el personal)' })
  async photo(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('photoId', new ParseUUIDPipe()) photoId: string,
    @CurrentUser() user: RequestUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, mimeType } = await this.incidents.photo(id, photoId, user);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(buffer);
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Cambia el estado (con reglas de transición) y avisa al ciudadano' })
  changeStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChangeStatusDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<IncidentDetail> {
    return this.incidents.changeStatus(id, dto, actor, getRequestMeta(req));
  }

  @Patch(':id/crew')
  @ApiBearerAuth()
  @Roles('SUPERVISOR', 'ADMIN')
  @ApiOperation({ summary: 'Asigna o quita la cuadrilla (SUPERVISOR, ADMIN)' })
  assignCrew(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignCrewDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<IncidentDetail> {
    return this.incidents.assignCrew(id, dto.crewId, actor, getRequestMeta(req));
  }

  @Post(':id/comments')
  @ApiBearerAuth()
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Agrega un comentario interno (no lo ve el ciudadano)' })
  addComment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: InternalCommentDto,
    @CurrentUser() actor: RequestUser,
  ): Promise<IncidentDetail> {
    return this.incidents.addComment(id, dto.text, actor);
  }
}
