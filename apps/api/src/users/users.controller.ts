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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { STAFF_ROLES, type Paginated, type StaffOption, type UserSummary } from '@aquagest/shared';
import { getRequestMeta, type RequestUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { CreateStaffDto, ListUsersQueryDto, UpdateUserDto } from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Usuarios')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('staff-options')
  @Roles(...STAFF_ROLES)
  @ApiOperation({ summary: 'Personal activo para asignar responsables (personal)' })
  staffOptions(): Promise<StaffOption[]> {
    return this.users.staffOptions();
  }

  @Get()
  @ApiOperation({ summary: 'Lista paginada de usuarios con filtros (ADMIN)' })
  list(@Query() query: ListUsersQueryDto): Promise<Paginated<UserSummary>> {
    return this.users.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Crea una cuenta de personal de SEDA (ADMIN)' })
  create(
    @Body() dto: CreateStaffDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<UserSummary> {
    return this.users.createStaff(dto, actor, getRequestMeta(req));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cambia rol, estado o sector de un usuario (ADMIN, auditado)' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: RequestUser,
    @Req() req: Request,
  ): Promise<UserSummary> {
    return this.users.update(id, dto, actor, getRequestMeta(req));
  }
}
