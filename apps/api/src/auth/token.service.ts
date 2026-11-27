import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@prisma/client';
import type { RequestMeta } from '../common/auth.types';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { UserWithRole } from '../users/user.mapper';

export interface IssuedRefreshToken {
  id: string;
  token: string;
  expiresAt: Date;
}

const INVALID_SESSION = 'Sesión inválida o expirada';

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/**
 * Emite access tokens (JWT) y gestiona refresh tokens opacos con rotación.
 *
 * - Cada refresh entrega un token nuevo y revoca el anterior.
 * - Si llega un token ya rotado fuera del margen de gracia, se asume robo y
 *   se revocan todas las sesiones del usuario.
 * - El margen de gracia evita expulsar al usuario cuando dos pestañas
 *   refrescan a la vez con la misma cookie.
 */
@Injectable()
export class TokenService {
  static readonly REUSE_GRACE_MS = 30_000;
  private readonly logger = new Logger(TokenService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  signAccessToken(user: { id: string; role: { name: string } }): Promise<string> {
    return this.jwt.signAsync(
      { sub: user.id, role: user.role.name },
      { expiresIn: this.accessTtlSeconds },
    );
  }

  async issueRefreshToken(
    userId: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<IssuedRefreshToken> {
    const token = randomBytes(48).toString('base64url');
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const created = await tx.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        expiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return { id: created.id, token, expiresAt };
  }

  async rotate(
    token: string,
    meta: RequestMeta,
  ): Promise<{ user: UserWithRole; refresh: IssuedRefreshToken }> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { include: { role: true } } },
    });
    if (!stored) throw new UnauthorizedException(INVALID_SESSION);

    if (stored.revokedAt) {
      const elapsed = Date.now() - stored.revokedAt.getTime();
      const isConcurrentRefresh =
        stored.replacedById !== null && elapsed < TokenService.REUSE_GRACE_MS;
      if (!isConcurrentRefresh) {
        this.logger.warn(
          `Reutilización de refresh token: se revocan las sesiones de ${stored.userId}`,
        );
        await this.revokeAllForUser(stored.userId);
      }
      throw new UnauthorizedException(INVALID_SESSION);
    }

    if (stored.expiresAt <= new Date() || !stored.user.isActive) {
      throw new UnauthorizedException(INVALID_SESSION);
    }

    return this.prisma.$transaction(async (tx) => {
      // Reclamo atómico: si otra petición ya lo rotó, esta pierde.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (claimed.count === 0) throw new UnauthorizedException(INVALID_SESSION);

      const next = await this.issueRefreshToken(stored.userId, meta, tx);
      await tx.refreshToken.update({ where: { id: stored.id }, data: { replacedById: next.id } });
      return { user: stored.user, refresh: next };
    });
  }

  async revoke(token: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(
    userId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
