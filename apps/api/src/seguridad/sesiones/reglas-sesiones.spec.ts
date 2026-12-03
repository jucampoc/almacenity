import {
  CABECERA_EMPRESA,
  cookieDeCierreCuenta,
  cookieDeSesionCuenta,
  describirAgente,
  esIdentificadorSesionCuenta,
  generarIdentificadorSesionCuenta,
  hashDeSesionCuenta,
  leerCodigoDeCabecera,
  nombreCookieSesionCuenta,
} from './reglas-sesiones';

describe('reglas de sesiones de cuentas', function () {
  it('genera identificadores opacos aleatorios y guarda solo su hash', function () {
    const a = generarIdentificadorSesionCuenta();
    const b = generarIdentificadorSesionCuenta();
    expect(a).not.toBe(b);
    expect(esIdentificadorSesionCuenta(a)).toBe(true);
    expect(esIdentificadorSesionCuenta('corto')).toBe(false);
    expect(esIdentificadorSesionCuenta(42)).toBe(false);
    expect(hashDeSesionCuenta(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeSesionCuenta(a)).not.toContain(a);
  });

  it('usa una cookie por empresa, con prefijo __Host- en el origen seguro', function () {
    expect(CABECERA_EMPRESA).toBe('x-almacenity-empresa');
    expect(nombreCookieSesionCuenta('bodega-1', true)).toBe('__Host-almacenity_sesion_bodega-1');
    expect(nombreCookieSesionCuenta('bodega-1', false)).toBe('almacenity_sesion_bodega-1');
    expect(nombreCookieSesionCuenta('otra', true)).not.toBe(
      nombreCookieSesionCuenta('bodega-1', true),
    );
  });

  it('la cookie es HttpOnly, Secure, SameSite=Lax, sin Domain y dura hasta el vencimiento', function () {
    const ahora = new Date('2027-01-13T12:00:00Z');
    const vence = new Date(ahora.getTime() + 12 * 60 * 60_000);
    const cookie = cookieDeSesionCuenta('bodega', true, 'IDENTIFICADOR', vence, ahora);
    expect(cookie).toBe(
      '__Host-almacenity_sesion_bodega=IDENTIFICADOR; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200; Secure',
    );
    expect(cookie).not.toMatch(/Domain/i);
    expect(cookieDeCierreCuenta('bodega', true)).toBe(
      '__Host-almacenity_sesion_bodega=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure',
    );
    expect(cookieDeSesionCuenta('bodega', false, 'X', vence, ahora)).not.toContain('Secure');
  });

  it.each([
    [undefined, null],
    [['bodega', 'otra'], null],
    ['Bodega', null],
    ['app', null],
    ['-bodega', null],
    ['bodega; x=1', null],
    ['bodega', 'bodega'],
  ])('lee de la cabecera solo un código de empresa válido (%p)', function (valor, esperado) {
    expect(leerCodigoDeCabecera(valor)).toBe(esperado);
  });

  it('describe el navegador y el sistema sin guardar el agente completo', function () {
    expect(
      describirAgente(
        'Mozilla/5.0 (Linux; Android 14; SM-A146) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome en Android');
    expect(
      describirAgente(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari en iOS');
    expect(describirAgente('Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/133.0')).toBe(
      'Firefox en Windows',
    );
    expect(describirAgente('curl/8.0')).toBeNull();
    expect(describirAgente(undefined)).toBeNull();
  });
});
