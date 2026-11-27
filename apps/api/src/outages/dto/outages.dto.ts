import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { OUTAGE_STATUSES, type OutageStatus } from '@aquagest/shared';
import { PaginationQueryDto } from '../../common/pagination';
import { Trim } from '../../common/transforms';

const ISO_MESSAGE = 'Fecha y hora inválidas (usa ISO 8601 con zona horaria)';

export class CreateOutageDto {
  @IsUUID('4', { message: 'Sector inválido' })
  sectorId: string;

  /** Inicio, p. ej. 2026-12-02T08:00:00-05:00 */
  @IsISO8601({ strict: true }, { message: ISO_MESSAGE })
  startsAt: string;

  @IsISO8601({ strict: true }, { message: ISO_MESSAGE })
  endsAt: string;

  @Trim()
  @IsString()
  @Length(5, 500, { message: 'El motivo debe tener entre 5 y 500 caracteres' })
  reason: string;

  /** Corte imprevisto: no exige las 48 h de anticipación. */
  @IsOptional()
  @IsBoolean()
  isEmergency?: boolean;
}

export class UpdateOutageDto {
  @IsOptional()
  @IsISO8601({ strict: true }, { message: ISO_MESSAGE })
  startsAt?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: ISO_MESSAGE })
  endsAt?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(5, 500, { message: 'El motivo debe tener entre 5 y 500 caracteres' })
  reason?: string;
}

export class CancelOutageDto {
  @Trim()
  @IsString()
  @Length(5, 300, { message: 'Indica el motivo de la cancelación (5 a 300 caracteres)' })
  reason: string;
}

export class ListOutagesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4')
  sectorId?: string;

  @IsOptional()
  @IsIn(OUTAGE_STATUSES)
  status?: OutageStatus;

  /** Solo cortes programados o en curso que aún no terminan. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  upcoming?: boolean;

  /** Cortes que empiezan desde esta fecha. */
  @IsOptional()
  @IsISO8601()
  from?: string;

  /** Cortes que empiezan hasta esta fecha. */
  @IsOptional()
  @IsISO8601()
  to?: string;
}
