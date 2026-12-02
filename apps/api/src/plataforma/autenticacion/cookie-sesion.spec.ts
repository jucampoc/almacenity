import {
  cookieDeCierre,
  cookieDeSesion,
  leerCookie,
  NOMBRE_COOKIE_LOCAL,
  NOMBRE_COOKIE_SEGURA,
  nombreCookieSesion,
} from './cookie-sesion';

const SEGURO = { origen: 'https://admin.almacenity.co', host: 'admin.almacenity.co', seguro: true };
const LOCAL = { origen: 'http://admin.localhost:5173', host: 'admin.localhost', seguro: false };

describe('cookie de sesión de plataforma', function () {
  it('usa el prefijo __Host- con https y un nombre simple en desarrollo http', function () {
    expect(nombreCookieSesion(SEGURO)).toBe(NOMBRE_COOKIE_SEGURA);
    expect(nombreCookieSesion(LOCAL)).toBe(NOMBRE_COOKIE_LOCAL);
  });

  it('emite una cookie HttpOnly, SameSite=Strict, sin dominio y con vencimiento absoluto', function () {
    const ahora = new Date('2026-12-01T10:00:00Z');
    const vence = new Date('2026-12-01T22:00:00Z');

    expect(cookieDeSesion(SEGURO, 'abc', vence, ahora)).toBe(
      `${NOMBRE_COOKIE_SEGURA}=abc; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200; Secure`,
    );
    expect(cookieDeSesion(LOCAL, 'abc', vence, ahora)).not.toContain('Secure');
    expect(cookieDeSesion(SEGURO, 'abc', vence, ahora)).not.toMatch(/Domain=/i);
    expect(cookieDeCierre(SEGURO)).toBe(
      `${NOMBRE_COOKIE_SEGURA}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Secure`,
    );
  });

  it('lee la cookie por nombre exacto y rechaza nombres repetidos', function () {
    expect(leerCookie('a=1; almacenity_plataforma=xyz; b=2', NOMBRE_COOKIE_LOCAL)).toBe('xyz');
    expect(leerCookie('x_almacenity_plataforma=xyz', NOMBRE_COOKIE_LOCAL)).toBeNull();
    expect(
      leerCookie('almacenity_plataforma=uno; almacenity_plataforma=dos', NOMBRE_COOKIE_LOCAL),
    ).toBeNull();
    expect(leerCookie(undefined, NOMBRE_COOKIE_LOCAL)).toBeNull();
  });
});
