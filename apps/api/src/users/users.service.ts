import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type RoleName } from '@prisma/client';
import { STAFF_ROLES, type Paginated, type StaffOption, type UserSummary } from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../auth/password';
import { TokenService } from '../auth/token.service';
import type { RequestMeta, RequestUser } from '../common/auth.types';
import { paginated, toSkipTake } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateStaffDto, ListUsersQueryDto, UpdateUserDto } from './dto/users.dto';
import { toUserSummary } from './user.mapper';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tokens: TokenService,
  ) {}

  /** Personal activo, para elegir responsables (reclamos). */
  async staffOptions(): Promise<StaffOption[]> {
    const rows = await this.prisma.usuario.findMany({
      where: { isActive: true, role: { name: { in: [...STAFF_ROLES] as RoleName[] } } },
      select: { id: true, firstName: true, lastName: true, role: { select: { name: true } } },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return rows.map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`, role: u.role.name }));
  }

  async list(query: ListUsersQueryDto): Promise<Paginated<UserSummary>> {
    const where: Prisma.UsuarioWhereInput = {
      ...(query.role ? { role: { name: query.role } } : {}),
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { dni: { startsWith: query.search } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.usuario.findMany({
        where,
        include: { role: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.usuario.count({ where }),
    ]);
    return paginated(items.map(toUserSummary), total, query);
  }

  async createStaff(
    dto: CreateStaffDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const passwordHash = await hashPassword(dto.password);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const role = await tx.rol.findUniqueOrThrow({ where: { name: dto.role } });
        const user = await tx.usuario.create({
          data: {
            dni: dto.dni,
            firstName: dto.firstName,
            lastName: dto.lastName,
            phone: dto.phone,
            email: dto.email,
            passwordHash,
            roleId: role.id,
          },
          include: { role: true },
        });
        const summary = toUserSummary(user);
        await this.audit.log(
          {
            userId: actor.id,
            action: 'CREAR',
            entity: 'Usuario',
            entityId: user.id,
            after: { ...summary },
            meta,
          },
          tx,
        );
        return summary;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya existe un usuario con ese DNI o correo');
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    actor: RequestUser,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const current = await this.prisma.usuario.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!current) throw new NotFoundException('Usuario no encontrado');

    // Evita que un administrador se quede sin acceso por error.
    if (
      id === actor.id &&
      (dto.isActive === false || (dto.role && dto.role !== current.role.name))
    ) {
      throw new BadRequestException('No puedes desactivarte ni cambiar tu propio rol');
    }

    return this.prisma.$transaction(async (tx) => {
      const role = dto.role ? await tx.rol.findUniqueOrThrow({ where: { name: dto.role } }) : null;
      const updated = await tx.usuario.update({
        where: { id },
        data: {
          ...(role ? { roleId: role.id } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.sectorId !== undefined ? { sectorId: dto.sectorId } : {}),
        },
        include: { role: true },
      });

      // Al desactivar o cambiar de rol se cierran sus sesiones: el nuevo rol
      // aplica en el siguiente inicio de sesión.
      const roleChanged = role !== null && role.id !== current.roleId;
      if (dto.isActive === false || roleChanged) await this.tokens.revokeAllForUser(id, tx);

      const after = toUserSummary(updated);
      await this.audit.log(
        {
          userId: actor.id,
          action: 'ACTUALIZAR',
          entity: 'Usuario',
          entityId: id,
          before: { ...toUserSummary(current) },
          after: { ...after },
          meta,
        },
        tx,
      );
      return after;
    });
  }
}
