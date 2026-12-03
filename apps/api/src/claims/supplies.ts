import { Body, ConflictException, Controller, Get, Injectable, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import type { Request } from 'express';
import { SUPPLY_NUMBER_REGEX, type SupplySummary } from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import { getRequestMeta, type RequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser } from '../common/decorators';
import { Trim } from '../common/transforms';
import { PrismaService } from '../prisma/prisma.service';

export class LinkSupplyDto {
  @Trim()
  @Matches(SUPPLY_NUMBER_REGEX, { message: 'El suministro debe tener entre 6 y 12 dígitos' })
  number: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 200)
  address?: string;
}

/** Suministros del ciudadano (para reclamos y, en la Fase 5, lecturas). */
@Injectable()
export class SuppliesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async mine(userId: string): Promise<SupplySummary[]> {
    const rows = await this.prisma.suministro.findMany({
      where: { ownerId: userId },
      include: { sector: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((s) => ({
      id: s.id,
      number: s.number,
      address: s.address,
      sectorName: s.sector?.name ?? null,
    }));
  }

  async link(dto: LinkSupplyDto, actor: RequestUser, meta: RequestMeta): Promise<SupplySummary[]> {
    const existing = await this.prisma.suministro.findUnique({ where: { number: dto.number } });
    if (existing?.ownerId && existing.ownerId !== actor.id) {
      throw new ConflictException('Ese suministro ya está asociado a otra cuenta');
    }
    const user = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: actor.id },
      select: { sectorId: true },
    });
    const supply = existing
      ? await this.prisma.suministro.update({
          where: { id: existing.id },
          data: { ownerId: actor.id, ...(dto.address ? { address: dto.address } : {}) },
        })
      : await this.prisma.suministro.create({
          data: {
            number: dto.number,
            address: dto.address || null,
            ownerId: actor.id,
            sectorId: user.sectorId,
          },
        });
    await this.audit.logSafe({
      userId: actor.id,
      action: 'VINCULAR',
      entity: 'Suministro',
      entityId: supply.id,
      after: { number: supply.number },
      meta,
    });
    return this.mine(actor.id);
  }
}

@ApiTags('Suministros')
@ApiBearerAuth()
@Controller('supplies')
export class SuppliesController {
  constructor(private readonly supplies: SuppliesService) {}

  @Get('mine')
  @ApiOperation({ summary: 'Mis suministros' })
  mine(@CurrentUser() user: RequestUser): Promise<SupplySummary[]> {
    return this.supplies.mine(user.id);
  }

  @Post('mine')
  @ApiOperation({ summary: 'Asocia un número de suministro a mi cuenta' })
  link(
    @Body() dto: LinkSupplyDto,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
  ): Promise<SupplySummary[]> {
    return this.supplies.link(dto, user, getRequestMeta(req));
  }
}
