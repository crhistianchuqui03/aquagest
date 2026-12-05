import {
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Request, Response } from 'express';
import {
  AUDIT_ENTITIES,
  DATE_KEY_REGEX,
  EXPORT_TYPES,
  STAFF_ROLES,
  type AuditLogEntry,
  type DashboardSummary,
  type ExportType,
  type Paginated,
} from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { PaginationQueryDto } from '../common/pagination';
import { DashboardService } from './dashboard.service';
import { DateRangeQueryDto, resolveRange } from './date-range';
import { ExportsService } from './exports.service';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class AuditQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Matches(DATE_KEY_REGEX, { message: 'Fecha "desde" inválida (AAAA-MM-DD)' })
  from?: string;

  @IsOptional()
  @Matches(DATE_KEY_REGEX, { message: 'Fecha "hasta" inválida (AAAA-MM-DD)' })
  to?: string;

  @IsOptional()
  @IsIn(AUDIT_ENTITIES, { message: 'Entidad desconocida' })
  entity?: string;

  /** Acción exacta, p. ej. CAMBIAR_ESTADO. */
  @IsOptional()
  @Transform(trim)
  @Matches(/^[A-Z_]{2,50}$/, { message: 'Acción inválida' })
  action?: string;

  /** Id del registro afectado (uuid, código o número). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  entityId?: string;

  /** Nombre o correo de quien hizo el cambio. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  user?: string;
}

@ApiTags('Dashboard y reportes')
@ApiBearerAuth()
@Controller()
export class ReportsController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly exports: ExportsService,
    private readonly audit: AuditService,
  ) {}

  @Get('dashboard')
  @Roles(...STAFF_ROLES)
  @ApiOperation({
    summary: 'Indicadores del panel',
    description:
      'Lo abierto y vencido es la situación actual; reportes, resoluciones, respuestas y ' +
      'lecturas anómalas se cuentan entre "from" y "to" (hora de Lima, por defecto 30 días).',
  })
  summary(@Query() query: DateRangeQueryDto): Promise<DashboardSummary> {
    return this.dashboard.summary(resolveRange(query));
  }

  @Get('exports/:type')
  @Roles('SUPERVISOR', 'ADMIN')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiProduces('text/csv')
  @ApiOperation({
    summary: 'Descarga un reporte CSV del periodo',
    description:
      'Tipos: incidencias, reclamos, lecturas-anomalas y auditoria (solo ADMIN). ' +
      'Máximo 10 000 filas; la cabecera X-Export-Truncated avisa si se recortó.',
  })
  async exportCsv(
    @Param('type') type: string,
    @Query() query: DateRangeQueryDto,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    if (!(EXPORT_TYPES as readonly string[]).includes(type)) {
      throw new NotFoundException('Tipo de reporte desconocido');
    }
    const result = await this.exports.export(
      type as ExportType,
      resolveRange(query),
      user,
      getRequestMeta(req),
    );
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${result.filename}"`,
      'Cache-Control': 'no-store',
      'X-Export-Rows': String(result.rows),
      'X-Export-Truncated': String(result.truncated),
      'Access-Control-Expose-Headers': 'Content-Disposition, X-Export-Rows, X-Export-Truncated',
    });
    return new StreamableFile(Buffer.from(result.csv, 'utf-8'));
  }

  @Get('audit')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Registro de auditoría: quién cambió qué y cuándo (ADMIN)' })
  auditLog(@Query() query: AuditQueryDto): Promise<Paginated<AuditLogEntry>> {
    const { start, end } = resolveRange(query);
    return this.audit.list({ ...query, start, end }, query);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [DashboardService, ExportsService],
})
export class ReportsModule {}
