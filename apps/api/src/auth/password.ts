import bcrypt from 'bcryptjs';

/** Coste de bcrypt: ~250 ms por hash, suficiente contra fuerza bruta offline. */
export const BCRYPT_ROUNDS = 12;

export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, BCRYPT_ROUNDS);

export const verifyPassword = (plain: string, hash: string): Promise<boolean> =>
  bcrypt.compare(plain, hash);

/**
 * Hash de relleno: cuando el usuario no existe se compara igual contra este
 * valor para que el tiempo de respuesta no revele qué cuentas existen.
 */
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync('aquagest-usuario-inexistente', BCRYPT_ROUNDS);
