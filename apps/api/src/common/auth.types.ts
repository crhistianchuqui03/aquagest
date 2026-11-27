import type { RoleName } from '@aquagest/shared';
import type { Request } from 'express';

/** Contenido firmado en el access token. */
export interface JwtPayload {
  sub: string;
  role: RoleName;
}

/** Usuario adjuntado a la petición por JwtAuthGuard. */
export interface RequestUser {
  id: string;
  role: RoleName;
}

export interface AuthenticatedRequest extends Request {
  user?: RequestUser;
}

/** Datos de la petición que se guardan en auditoría y sesiones. */
export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export function getRequestMeta(req: Request): RequestMeta {
  const userAgent = req.headers['user-agent'];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 500) : null,
  };
}
