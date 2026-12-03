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
  type ClaimDetail,
  type ClaimSummary,
  type Paginated,
} from '@aquagest/shared';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { PaginationQueryDto } from '../common/pagination';
import { UploadErrorsFilter } from '../incidents/upload-errors.filter';
import { ClaimsService, MAX_ATTACHMENTS } from './claims.service';
import {
  AdvanceClaimDto,
  AssignClaimDto,
  ClaimCommentDto,
  CreateClaimDto,
  ListClaimsQueryDto,
  RespondClaimDto,
} from './dto/claims.dto';

const MAX_MB = BUSINESS_DEFAULTS.maxUploadMb;

@ApiTags('Reclamos')
@ApiBearerAuth()
@Controller('claims')
export class ClaimsController {
  constructor(private readonly claims: ClaimsService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Presenta un reclamo formal (multipart: campos + hasta 2 fotos en "attachments")',
    description: 'Genera el código AQG-AAAA-NNNNNN y la fecha límite en días hábiles.',
  })
  @UseFilters(new UploadErrorsFilter(MAX_MB, MAX_ATTACHMENTS))
  @UseInterceptors(
    FilesInterceptor('attachments', MAX_ATTACHMENTS, {
      limits: { fileSize: MAX_MB * 1024 * 1024, files: MAX_ATTACHMENTS, fields: 10 },
    }),
  )
  create(
    @Body() dto: CreateClaimDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<ClaimDetail> {
    return this.claims.create(dto, files ?? [], actor, getRequestMeta(req));
  }

  @Get('mine')
  @ApiOperation({ summary: 'Mis reclamos con su plazo' })
  mine(
    @CurrentUser() user: RequestUser,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<ClaimSummary>> {
    return this.claims.listMine(user.id, query);
  }

  @Get()
  @Roles(...STAFF_ROLES)
  @ApiOperation({
    summary: 'Bandeja de reclamos: filtros por estado, vencidos y asignados (personal)',
  })
  list(
    @Query() query: ListClaimsQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<Paginated<ClaimSummary>> {
    return this.claims.list(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle con línea de tiempo y plazo' })
  detail(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<ClaimDetail> {
    return this.claims.detail(id, user);
  }

  @Get(':id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Adjunto del reclamo (solo el ciudadano dueño y el personal)' })
  async attachment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('attachmentId', new ParseUUIDPipe()) attachmentId: string,
    @CurrentUser() user: RequestUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, mimeType } = await this.claims.attachment(id, attachmentId, user);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(buffer);
  }

  @Patch(':id/status')
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Avanza el trámite: Recibido → En revisión → En atención' })
  advance(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdvanceClaimDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<ClaimDetail> {
    return this.claims.advance(id, dto, actor, getRequestMeta(req));
  }

  @Post(':id/response')
  @Roles(...STAFF_ROLES)
  @ApiOperation({
    summary: 'Respuesta formal: cierra el reclamo como resuelto o rechazado y avisa al ciudadano',
  })
  respond(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RespondClaimDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<ClaimDetail> {
    return this.claims.respond(id, dto, actor, getRequestMeta(req));
  }

  @Patch(':id/assignee')
  @Roles('SUPERVISOR', 'ADMIN')
  @ApiOperation({ summary: 'Asigna el responsable del reclamo (SUPERVISOR, ADMIN)' })
  assign(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignClaimDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<ClaimDetail> {
    return this.claims.assign(id, dto.userId, actor, getRequestMeta(req));
  }

  @Post(':id/comments')
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Comentario interno (no lo ve el ciudadano)' })
  addComment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ClaimCommentDto,
    @CurrentUser() actor: RequestUser,
  ): Promise<ClaimDetail> {
    return this.claims.addComment(id, dto.text, actor);
  }
}
