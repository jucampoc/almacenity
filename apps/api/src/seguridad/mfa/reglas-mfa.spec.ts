import {
  contextoCifradoTotp,
  generarTokenIngreso,
  hashSha256,
  identificadorUsuarioWebauthnCuenta,
  intentoMfa,
  leerTokenIngreso,
  rpIdDe,
} from './reglas-mfa';

describe('reglas de MFA de cuentas', function () {
  it('el token de ingreso lleva la empresa y solo se guarda su hash', function () {
    const token = generarTokenIngreso(42);
    expect(token).toMatch(/^42\.[A-Za-z0-9_-]{43}$/);
    expect(leerTokenIngreso(token)).toEqual({ empresaId: 42, hash: hashSha256(token) });
    expect(generarTokenIngreso(42)).not.toBe(token);
  });

  it.each([
    undefined,
    '',
    'sin-punto',
    `0.${'a'.repeat(43)}`,
    `-1.${'a'.repeat(43)}`,
    `2147483648.${'a'.repeat(43)}`,
    `4.${'a'.repeat(42)}`,
    `4.${'a'.repeat(44)}`,
    `4.${'a'.repeat(42)}=`,
    ['4.x'],
  ])('rechaza el token de ingreso mal formado %p', function (valor) {
    expect(leerTokenIngreso(valor)).toBeNull();
  });

  it('el RP ID es el dominio público para él y sus subdominios, y el host en otro caso', function () {
    expect(rpIdDe('app.almacenity.com', 'almacenity.com')).toBe('almacenity.com');
    expect(rpIdDe('Bodega.Almacenity.com.', 'almacenity.com')).toBe('almacenity.com');
    expect(rpIdDe('almacenity.com', 'almacenity.com')).toBe('almacenity.com');
    expect(rpIdDe('localhost', 'almacenity.com')).toBe('localhost');
    expect(rpIdDe('otroalmacenity.com', 'almacenity.com')).toBe('otroalmacenity.com');
    expect(rpIdDe('localhost', '')).toBe('localhost');
  });

  it('el contexto de cifrado y el identificador WebAuthn separan empresa y cuenta', function () {
    expect(contextoCifradoTotp(1, 2).equals(contextoCifradoTotp(1, 2))).toBe(true);
    expect(contextoCifradoTotp(1, 2).equals(contextoCifradoTotp(2, 1))).toBe(false);
    expect(new TextDecoder().decode(identificadorUsuarioWebauthnCuenta(3, 9))).toBe('cuenta:3:9');
  });

  it('los intentos de MFA se cuentan por cuenta y empresa, sin correo ni secretos', function () {
    expect(intentoMfa('verificacion_mfa', '203.0.113.1', 3, 9)).toEqual({
      operacion: 'verificacion_mfa',
      ip: '203.0.113.1',
      empresa: 'empresa-3',
      correo: 'cuenta-9',
    });
  });
});
