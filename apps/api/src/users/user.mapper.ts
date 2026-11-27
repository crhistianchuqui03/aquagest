import type { Prisma } from '@prisma/client';
import type { AuthUser, UserSummary } from '@aquagest/shared';

export type UserWithRole = Prisma.UsuarioGetPayload<{ include: { role: true } }>;

/** Convierte la entidad a la forma pública: nunca expone el hash de contraseña. */
export function toAuthUser(user: UserWithRole): AuthUser {
  return {
    id: user.id,
    dni: user.dni,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone,
    role: user.role.name,
    sectorId: user.sectorId,
  };
}

export function toUserSummary(user: UserWithRole): UserSummary {
  return {
    ...toAuthUser(user),
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}
