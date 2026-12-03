import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  BUSINESS_DEFAULTS,
  STAFF_ROLES,
  type AnomalousReading,
  type ConsumptionAnalysis,
  type MeterReading,
  type Paginated,
  type ReadingsOverview,
} from '@aquagest/shared';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { UploadErrorsFilter } from '../incidents/upload-errors.filter';
import { AnomalousQueryDto, CreateReadingDto } from './readings.dto';
import { ReadingsService } from './readings.service';

const MAX_MB = BUSINESS_DEFAULTS.maxUploadMb;

@ApiTags('Lecturas de medidor')
@ApiBearerAuth()
@Controller('supplies/:supplyId/readings')
export class SupplyReadingsController {
  constructor(private readonly readings: ReadingsService) {}

  @Get()
  @ApiOperation({ summary: 'Historial de lecturas, consumo por periodo y promedio' })
  overview(
    @Param('supplyId', new ParseUUIDPipe()) supplyId: string,
    @CurrentUser() user: RequestUser,
  ): Promise<ReadingsOverview> {
    return this.readings.overview(supplyId, user);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Registra una lectura con foto del medidor y la compara con el promedio',
    description: 'Multipart: "value" (m³), "readingDate" opcional (AAAA-MM-DD) y "photo".',
  })
  @UseFilters(new UploadErrorsFilter(MAX_MB, 1))
  @UseInterceptors(
    FileInterceptor('photo', { limits: { fileSize: MAX_MB * 1024 * 1024, files: 1, fields: 5 } }),
  )
  create(
    @Param('supplyId', new ParseUUIDPipe()) supplyId: string,
    @Body() dto: CreateReadingDto,
    @UploadedFile() photo: Express.Multer.File | undefined,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
  ): Promise<{ reading: MeterReading; analysis: ConsumptionAnalysis }> {
    return this.readings.create(supplyId, dto, photo, user, getRequestMeta(req));
  }

  @Get(':readingId/photo')
  @ApiOperation({ summary: 'Foto del medidor (titular y personal)' })
  async photo(
    @Param('supplyId', new ParseUUIDPipe()) supplyId: string,
    @Param('readingId', new ParseUUIDPipe()) readingId: string,
    @CurrentUser() user: RequestUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, mimeType } = await this.readings.photo(supplyId, readingId, user);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(buffer);
  }
}

@ApiTags('Lecturas de medidor')
@ApiBearerAuth()
@Controller('readings')
export class ReadingsController {
  constructor(private readonly readings: ReadingsService) {}

  @Get('anomalous')
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Lecturas con consumo anómalo recientes (personal)' })
  anomalous(@Query() query: AnomalousQueryDto): Promise<Paginated<AnomalousReading>> {
    return this.readings.anomalous(query);
  }
}

@Module({
  controllers: [SupplyReadingsController, ReadingsController],
  providers: [ReadingsService],
})
export class ReadingsModule {}
