import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, RoleName } from '@prisma/client';
import { DNI_REGEX, type AuthSession, type AuthUser } from '@aquagest/shared';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta } from '../common/auth.types';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { toAuthUser, type UserWithRole } from '../users/user.mapper';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import type { UpdateProfileDto } from './dto/update-profile.dto';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './password';
import { TokenService, type IssuedRefreshToken } from './token.service';

/** Sesión completa: lo que va al cuerpo de la respuesta + el refresh para la cookie. */
export interface SessionResult {
  session: AuthSession;
  refresh: IssuedRefreshToken;
}

const INVALID_CREDENTIALS = 'Correo, DNI o contraseña incorrectos';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async register(dto: RegisterDto, meta: RequestMeta): Promise<SessionResult> {
    const duplicate = await this.prisma.usuario.findFirst({
      where: { OR: [{ dni: dto.dni }, { email: dto.email }] },
      select: { dni: true },
    });
    if (duplicate) {
      throw new ConflictException(
        duplicate.dni === dto.dni
          ? 'Ya existe una cuenta con ese DNI'
          : 'Ya existe una cuenta con ese correo',
      );
    }

    if (dto.sectorId) {
      const sector = await this.prisma.sector.findFirst({
        where: { id: dto.sectorId, isActive: true },
        select: { id: true },
      });
      if (!sector) throw new BadRequestException('El sector seleccionado no existe');
    }

    const passwordHash = await hashPassword(dto.password);
    const consentVersion = this.config.get('CONSENT_VERSION', { infer: true });

    const user = await this.prisma
      .$transaction(async (tx) => {
        // Nota: si dos registros con el mismo DNI llegan a la vez, la restricción
        // única de la BD rechaza el segundo (ver catch más abajo).
        const role = await tx.rol.findUniqueOrThrow({ where: { name: RoleName.CIUDADANO } });
        const created = await tx.usuario.create({
          data: {
            dni: dto.dni,
            firstName: dto.firstName,
            lastName: dto.lastName,
            phone: dto.phone,
            email: dto.email,
            passwordHash,
            roleId: role.id,
            sectorId: dto.sectorId ?? null,
            consentAcceptedAt: new Date(),
            consentVersion,
            // El registro abre sesión de inmediato: cuenta como primer acceso.
            lastLoginAt: new Date(),
          },
          include: { role: true },
        });

        if (dto.supplyNumber) await this.linkSupply(tx, created.id, dto.supplyNumber, dto.sectorId);

        await this.audit.log(
          {
            userId: created.id,
            action: 'REGISTRO',
            entity: 'Usuario',
            entityId: created.id,
            after: { ...toAuthUser(created), consentVersion },
            meta,
          },
          tx,
        );
        return created;
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('Ya existe una cuenta con ese DNI o correo');
        }
        throw error;
      });

    return this.createSession(user, meta);
  }

  async login(dto: LoginDto, meta: RequestMeta): Promise<SessionResult> {
    const identifier = dto.identifier.toLowerCase();
    const where = DNI_REGEX.test(identifier) ? { dni: identifier } : { email: identifier };
    const user = await this.prisma.usuario.findUnique({ where, include: { role: true } });

    // Siempre se ejecuta bcrypt para no revelar por tiempo si la cuenta existe.
    const validPassword = await verifyPassword(
      dto.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!user || !validPassword) {
      if (user) {
        await this.audit.logSafe({
          userId: user.id,
          action: 'LOGIN_FALLIDO',
          entity: 'Usuario',
          entityId: user.id,
          meta,
        });
      }
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Tu cuenta está desactivada. Comunícate con SEDA Juliaca.');
    }

    await this.prisma.usuario.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.logSafe({
      userId: user.id,
      action: 'LOGIN',
      entity: 'Usuario',
      entityId: user.id,
      meta,
    });
    return this.createSession(user, meta);
  }

  async refresh(refreshToken: string, meta: RequestMeta): Promise<SessionResult> {
    const { user, refresh } = await this.tokens.rotate(refreshToken, meta);
    const accessToken = await this.tokens.signAccessToken(user);
    return { session: this.buildSession(accessToken, user), refresh };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.tokens.revoke(refreshToken);
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.usuario.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Sesión inválida o expirada');
    return toAuthUser(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto, meta: RequestMeta): Promise<AuthUser> {
    if (dto.sectorId) {
      const sector = await this.prisma.sector.findFirst({
        where: { id: dto.sectorId, isActive: true },
        select: { id: true },
      });
      if (!sector) throw new BadRequestException('El sector seleccionado no existe');
    }
    const before = await this.prisma.usuario.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!before || !before.isActive) throw new UnauthorizedException('Sesión inválida o expirada');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.usuario.update({
        where: { id: userId },
        data: {
          ...(dto.sectorId !== undefined ? { sectorId: dto.sectorId } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        },
        include: { role: true },
      });
      const after = toAuthUser(updated);
      await this.audit.log(
        {
          userId,
          action: 'ACTUALIZAR_PERFIL',
          entity: 'Usuario',
          entityId: userId,
          before: { ...toAuthUser(before) },
          after: { ...after },
          meta,
        },
        tx,
      );
      return after;
    });
  }

  private async createSession(user: UserWithRole, meta: RequestMeta): Promise<SessionResult> {
    const [accessToken, refresh] = await Promise.all([
      this.tokens.signAccessToken(user),
      this.tokens.issueRefreshToken(user.id, meta),
    ]);
    return { session: this.buildSession(accessToken, user), refresh };
  }

  private buildSession(accessToken: string, user: UserWithRole): AuthSession {
    return { accessToken, expiresIn: this.tokens.accessTtlSeconds, user: toAuthUser(user) };
  }

  /** Asocia el suministro al ciudadano; lo crea si aún no existe en el sistema. */
  private async linkSupply(
    tx: Prisma.TransactionClient,
    userId: string,
    number: string,
    sectorId: string | undefined,
  ): Promise<void> {
    const supply = await tx.suministro.findUnique({ where: { number } });
    if (supply?.ownerId && supply.ownerId !== userId) {
      throw new ConflictException('Ese suministro ya está asociado a otra cuenta');
    }
    if (supply) {
      await tx.suministro.update({ where: { id: supply.id }, data: { ownerId: userId } });
    } else {
      await tx.suministro.create({ data: { number, ownerId: userId, sectorId: sectorId ?? null } });
    }
  }
}
