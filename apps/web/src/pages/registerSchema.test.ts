import { emptyRegisterForm, validateRegister } from './registerSchema';

const valid = {
  ...emptyRegisterForm,
  dni: '71234567',
  firstName: ' Rosa ',
  lastName: 'Ccama',
  phone: '987654321',
  email: 'Rosa@Example.com',
  password: 'Clave1234',
  confirmPassword: 'Clave1234',
  acceptPrivacyPolicy: true,
};

describe('validateRegister', () => {
  it('acepta un formulario válido y limpia los datos para la API', () => {
    const { data, errors } = validateRegister(valid);
    expect(errors).toBeNull();
    expect(data).toEqual({
      dni: '71234567',
      firstName: 'Rosa',
      lastName: 'Ccama',
      phone: '987654321',
      email: 'rosa@example.com',
      password: 'Clave1234',
      acceptPrivacyPolicy: true,
    });
  });

  it('exige aceptar la política de privacidad', () => {
    const { errors } = validateRegister({ ...valid, acceptPrivacyPolicy: false });
    expect(errors?.acceptPrivacyPolicy).toBe('validation.privacy');
  });

  it('valida DNI, celular y contraseña con las reglas compartidas', () => {
    const { errors } = validateRegister({
      ...valid,
      dni: '123',
      phone: '851234567',
      password: 'solotexto',
      confirmPassword: 'solotexto',
    });
    expect(errors).toMatchObject({
      dni: 'validation.dni',
      phone: 'validation.phone',
      password: 'validation.password',
    });
  });

  it('detecta contraseñas que no coinciden', () => {
    const { errors } = validateRegister({ ...valid, confirmPassword: 'Otra1234' });
    expect(errors?.confirmPassword).toBe('validation.passwordMatch');
  });

  it('incluye suministro y sector solo si se llenaron', () => {
    const { data } = validateRegister({ ...valid, supplyNumber: '10045872', sectorId: 'abc' });
    expect(data).toMatchObject({ supplyNumber: '10045872', sectorId: 'abc' });
  });
});
