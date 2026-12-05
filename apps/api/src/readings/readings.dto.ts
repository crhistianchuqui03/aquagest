import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import { DATE_KEY_REGEX } from '@aquagest/shared';
import { PaginationQueryDto } from '../common/pagination';

/** Campos del formulario multipart; la foto del medidor llega en "photo". */
export class CreateReadingDto {
  /** Lectura acumulada que marca el medidor, en m³ (hasta 3 decimales). */
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 }, { message: 'Escribe la lectura en m³ (hasta 3 decimales)' })
  @Min(0, { message: 'La lectura no puede ser negativa' })
  @Max(9_999_999, { message: 'La lectura es demasiado grande' })
  value: number;

  /** Fecha de la lectura (AAAA-MM-DD). Por defecto, hoy en Lima. */
  @IsOptional()
  @Matches(DATE_KEY_REGEX, { message: 'Fecha inválida (AAAA-MM-DD)' })
  readingDate?: string;
}

export class AnomalousQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4')
  sectorId?: string;

  /** Lecturas registradas en los últimos N días (por defecto 60). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}
