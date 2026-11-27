import { z } from 'zod';
import { DNI_REGEX, PASSWORD_REGEX, PHONE_REGEX, SUPPLY_NUMBER_REGEX } from '@aquagest/shared';

/**
 * Validación del registro en el cliente. Usa las mismas reglas que la API
 * (constantes de @aquagest/shared); los mensajes son claves de i18n.
 */
export const registerSchema = z
  .object({
    dni: z.string().trim().regex(DNI_REGEX, 'validation.dni'),
    firstName: z.string().trim().min(2, 'validation.name').max(100, 'validation.name'),
    lastName: z.string().trim().min(2, 'validation.name').max(100, 'validation.name'),
    phone: z.string().trim().regex(PHONE_REGEX, 'validation.phone'),
    email: z.string().trim().toLowerCase().email('validation.email'),
    password: z.string().regex(PASSWORD_REGEX, 'validation.password'),
    confirmPassword: z.string(),
    supplyNumber: z
      .string()
      .trim()
      .refine((v) => v === '' || SUPPLY_NUMBER_REGEX.test(v), 'validation.supply'),
    sectorId: z.string(),
    acceptPrivacyPolicy: z.literal(true, { errorMap: () => ({ message: 'validation.privacy' }) }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'validation.passwordMatch',
  });

export type RegisterForm = z.input<typeof registerSchema>;
export type RegisterField = keyof RegisterForm;
export type RegisterErrors = Partial<Record<RegisterField, string>>;

export const emptyRegisterForm: Omit<RegisterForm, 'acceptPrivacyPolicy'> & {
  acceptPrivacyPolicy: boolean;
} = {
  dni: '',
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  password: '',
  confirmPassword: '',
  supplyNumber: '',
  sectorId: '',
  acceptPrivacyPolicy: false,
};

/** Valida y devuelve el cuerpo listo para la API o los errores por campo (claves i18n). */
export function validateRegister(form: typeof emptyRegisterForm) {
  const result = registerSchema.safeParse(form);
  if (result.success) {
    const { confirmPassword: _confirm, supplyNumber, sectorId, ...rest } = result.data;
    return {
      data: {
        ...rest,
        ...(supplyNumber ? { supplyNumber } : {}),
        ...(sectorId ? { sectorId } : {}),
      },
      errors: null,
    };
  }
  const errors: RegisterErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as RegisterField;
    errors[field] ??= issue.message;
  }
  return { data: null, errors };
}
