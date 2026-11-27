import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { TIME_REGEX, type SectorBoundary } from '@aquagest/shared';
import { PaginationQueryDto } from '../../common/pagination';
import { Trim } from '../../common/transforms';

export class CreateSectorDto {
  /** Código corto y único, p. ej. JUL-CEN. */
  @Trim()
  @Matches(/^[A-Z0-9-]{3,20}$/, {
    message: 'El código debe tener 3 a 20 caracteres: mayúsculas, números o guiones',
  })
  code: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 500)
  description?: string;

  /** GeoJSON Polygon o MultiPolygon con coordenadas [longitud, latitud]. */
  @IsObject({ message: 'El límite debe ser un objeto GeoJSON' })
  boundary: SectorBoundary;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSectorDto extends PartialType(CreateSectorDto) {}

export class ListSectorsQueryDto extends PaginationQueryDto {
  /** Incluir sectores desactivados. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;
}

export class ScheduleItemDto {
  /** Día ISO: 1 = lunes … 7 = domingo. */
  @IsInt()
  @Min(1)
  @Max(7)
  dayOfWeek: number;

  /** Hora local HH:mm. */
  @Matches(TIME_REGEX, { message: 'La hora de inicio debe tener formato HH:mm' })
  startTime: string;

  @Matches(TIME_REGEX, { message: 'La hora de fin debe tener formato HH:mm' })
  endTime: string;

  @IsOptional()
  @IsString()
  @Length(0, 200)
  notes?: string;
}

/** Reemplaza el horario semanal completo del sector. */
export class ReplaceSchedulesDto {
  @IsArray()
  @ArrayMaxSize(70)
  @ValidateNested({ each: true })
  @Type(() => ScheduleItemDto)
  items: ScheduleItemDto[];
}

export class LocateQueryDto {
  @Type(() => Number)
  @IsLatitude({ message: 'Latitud inválida' })
  lat: number;

  @Type(() => Number)
  @IsLongitude({ message: 'Longitud inválida' })
  lng: number;
}
