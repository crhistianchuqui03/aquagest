import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  INCIDENT_STATUSES,
  INCIDENT_TYPES,
  type IncidentStatus,
  type IncidentType,
} from '@aquagest/shared';
import { PaginationQueryDto } from '../../common/pagination';
import { Trim } from '../../common/transforms';

const toBoolean = () => Transform(({ value }) => value === true || value === 'true');

/** Campos del formulario multipart; las fotos llegan aparte en "photos". */
export class CreateIncidentDto {
  @IsIn(INCIDENT_TYPES, { message: 'Tipo de problema inválido' })
  type: IncidentType;

  @Trim()
  @IsString()
  @Length(10, 1000, { message: 'Describe el problema con 10 a 1000 caracteres' })
  description: string;

  @Type(() => Number)
  @IsLatitude({ message: 'Latitud inválida' })
  latitude: number;

  @Type(() => Number)
  @IsLongitude({ message: 'Longitud inválida' })
  longitude: number;

  /** Referencia escrita por el ciudadano (calle, número, esquina). */
  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 200)
  address?: string;

  /** Id generado en el dispositivo: reenviar el mismo reporte no lo duplica. */
  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{8,64}$/, { message: 'Identificador de envío inválido' })
  clientId?: string;
}

export class ListIncidentsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(INCIDENT_STATUSES)
  status?: IncidentStatus;

  @IsOptional()
  @IsIn(INCIDENT_TYPES)
  type?: IncidentType;

  @IsOptional()
  @IsUUID('4')
  sectorId?: string;

  @IsOptional()
  @IsUUID('4')
  crewId?: string;

  /** Solo las que aún requieren trabajo (reportada, en revisión, asignada, en atención). */
  @IsOptional()
  @toBoolean()
  @IsBoolean()
  open?: boolean;

  /** Número de reporte, dirección o texto de la descripción. */
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;
}

export class MapQueryDto {
  @IsOptional()
  @IsIn(INCIDENT_TYPES)
  type?: IncidentType;

  /** true: abiertas (por defecto); false: resueltas. */
  @IsOptional()
  @toBoolean()
  @IsBoolean()
  open?: boolean;

  /** Antigüedad máxima en días (por defecto 90). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}

export class ChangeStatusDto {
  @IsIn(INCIDENT_STATUSES, { message: 'Estado inválido' })
  status: IncidentStatus;

  /** Obligatorio al descartar: el ciudadano verá el motivo. */
  @IsOptional()
  @Trim()
  @IsString()
  @Length(3, 500, { message: 'El comentario debe tener entre 3 y 500 caracteres' })
  comment?: string;
}

export class AssignCrewDto {
  /** null deja la incidencia sin cuadrilla. */
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4', { message: 'Cuadrilla inválida' })
  crewId: string | null;
}

export class InternalCommentDto {
  @Trim()
  @IsString()
  @Length(2, 1000, { message: 'El comentario debe tener entre 2 y 1000 caracteres' })
  text: string;
}
