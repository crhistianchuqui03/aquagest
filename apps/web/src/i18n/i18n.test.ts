import { translate } from './index';

describe('translate', () => {
  it('devuelve el texto en español', () => {
    expect(translate('es', 'auth.loginTitle')).toBe('Iniciar sesión');
  });

  it('reemplaza parámetros', () => {
    expect(translate('es', 'citizen.greeting', { name: 'Rosa' })).toBe('Hola, Rosa');
  });

  it('usa el español cuando falta la traducción en quechua o aimara', () => {
    expect(translate('qu', 'auth.loginTitle')).toBe('Iniciar sesión');
    expect(translate('ay', 'auth.logout')).toBe('Cerrar sesión');
  });

  it('devuelve la clave si no existe en ningún idioma', () => {
    expect(translate('es', 'no.existe')).toBe('no.existe');
  });
});
