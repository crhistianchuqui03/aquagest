import {
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { PartialType, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { IsBoolean, IsOptional, IsString, Length, Matches } from 'class-validator';
import type { Request } from 'express';
import { OPEN_INCIDENT_STATUSES, PHONE_REGEX, STAFF_ROLES, type Crew } from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import { getRequestMeta, type RequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { Trim } from '../common/transforms';
import { PrismaService } from '../prisma/prisma.service';

export class CreateCrewDto {
  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 150)
  leaderName?: string;

  @IsOptional()
  @Trim()
  @Matches(PHONE_REGEX, { message: 'El celular debe tener 9 dígitos y empezar con 9' })
  phone?: string;
}

export class UpdateCrewDto extends PartialType(CreateCrewDto) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Cuadrillas de campo: CRUD básico y carga de trabajo abierta. */
@Injectable()
export class CrewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<Crew[]> {
    const crews = await this.prisma.cuadrilla.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: {
        _count: {
          select: { incidents: { where: { status: { in: [...OPEN_INCIDENT_STATUSES] } } } },
        },
      },
    });
    return crews.map((c) => ({
      id: c.id,
      name: c.name,
      leaderName: c.leaderName,
      phone: c.phone,
      isActive: c.isActive,
      openIncidents: c._count.incidents,
    }));
  }

  async create(dto: CreateCrewDto, actor: RequestUser, meta: RequestMeta): Promise<Crew> {
    try {
      const crew = await this.prisma.cuadrilla.create({
        data: { name: dto.name, leaderName: dto.leaderName || null, phone: dto.phone || null },
      });
      await this.audit.logSafe({
        userId: actor.id,
        action: 'CREAR',
        entity: 'Cuadrilla',
        entityId: crew.id,
        after: { ...crew },
        meta,
      });
      return { ...crew, openIncidents: 0 };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya existe una cuadrilla con ese nombre');
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdateCrewDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<Crew> {
    const before = await this.prisma.cuadrilla.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Cuadrilla no encontrada');
    try {
      await this.prisma.cuadrilla.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.leaderName !== undefined ? { leaderName: dto.leaderName || null } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya existe una cuadrilla con ese nombre');
      }
      throw error;
    }
    const after = (await this.list()).find((c) => c.id === id)!;
    await this.audit.logSafe({
      userId: actor.id,
      action: 'ACTUALIZAR',
      entity: 'Cuadrilla',
      entityId: id,
      before: { ...before },
      after: { ...after },
      meta,
    });
    return after;
  }
}

@ApiTags('Cuadrillas')
@ApiBearerAuth()
@Controller('crews')
export class CrewsController {
  constructor(private readonly crews: CrewsService) {}

  @Get()
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Cuadrillas con sus incidencias abiertas (personal)' })
  list(): Promise<Crew[]> {
    return this.crews.list();
  }

  @Post()
  @Roles('SUPERVISOR', 'ADMIN')
  @ApiOperation({ summary: 'Crea una cuadrilla (SUPERVISOR, ADMIN)' })
  create(
    @Body() dto: CreateCrewDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<Crew> {
    return this.crews.create(dto, actor, getRequestMeta(req));
  }

  @Patch(':id')
  @Roles('SUPERVISOR', 'ADMIN')
  @ApiOperation({ summary: 'Edita o desactiva una cuadrilla (SUPERVISOR, ADMIN)' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCrewDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<Crew> {
    return this.crews.update(id, dto, actor, getRequestMeta(req));
  }
}
