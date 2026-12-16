import { BuzonLocalCorreo, CAPACIDAD_BUZON_LOCAL } from './buzon-local-correo';
import {
  ambitoDePlazo,
  CorreoNoConfigurado,
  ErrorCorreoTransaccional,
  MENSAJE_BUZON_SOLO_LOCAL,
  MENSAJE_CANAL_DESCONOCIDO,
  MENSAJE_CORREO_NO_CONFIGURADO,
  RETRY_AFTER_REPRESENTABLE_S,
  segundosDeRetryAfter,
} from './correo-transaccional';
import { crearCorreoTransaccional } from './proveedor-correo-transaccional';

const MENSAJE = { destinatario: 'ana@bodega.co', asunto: 'Asunto', texto: 'Texto' };

describe('Correo transaccional', function () {
  it.each(['development', 'test'])(
    'el buzón local se habilita con NODE_ENV=%s',
    function (entorno) {
      expect(new BuzonLocalCorreo(entorno)).toBeInstanceOf(BuzonLocalCorreo);
    },
  );

  it.each([undefined, '', 'production', 'staging', 'Development'])(
    'el buzón local falla fuera de desarrollo y pruebas (%j)',
    function (entorno) {
      expect(function () {
        return new BuzonLocalCorreo(entorno);
      }).toThrow(MENSAJE_BUZON_SOLO_LOCAL);
    },
  );

  it('el buzón guarda los mensajes en memoria, devuelve copias y se puede vaciar', async function () {
    const buzon = new BuzonLocalCorreo('test');
    await buzon.enviar(MENSAJE);
    const leidos = buzon.mensajes();
    expect(leidos).toEqual([MENSAJE]);
    leidos[0].texto = 'cambiado';
    expect(buzon.mensajes()[0].texto).toBe('Texto');
    buzon.vaciar();
    expect(buzon.mensajes()).toEqual([]);
  });

  it('el buzón conserva solo los mensajes más recientes', async function () {
    const buzon = new BuzonLocalCorreo('test');
    for (let indice = 0; indice < CAPACIDAD_BUZON_LOCAL + 5; indice += 1) {
      await buzon.enviar({ ...MENSAJE, asunto: String(indice) });
    }
    const mensajes = buzon.mensajes();
    expect(mensajes).toHaveLength(CAPACIDAD_BUZON_LOCAL);
    expect(mensajes[0].asunto).toBe('5');
  });

  it.each(['', 'sin-arroba', 'a@b@c', 'ana <ana@bodega.co>', `${'a'.repeat(250)}@b.co`])(
    'el buzón rechaza el destinatario %j sin guardarlo',
    async function (destinatario) {
      const buzon = new BuzonLocalCorreo('test');
      await expect(buzon.enviar({ ...MENSAJE, destinatario })).rejects.toBeInstanceOf(
        ErrorCorreoTransaccional,
      );
      expect(buzon.mensajes()).toEqual([]);
    },
  );

  it('sin proveedor configurado el envío falla sin repetir el contenido del mensaje', async function () {
    const error = await new CorreoNoConfigurado().enviar().catch(function (fallo: unknown) {
      return fallo as Error;
    });
    expect(error).toBeInstanceOf(ErrorCorreoTransaccional);
    expect((error as Error).message).toBe(MENSAJE_CORREO_NO_CONFIGURADO);
  });

  it.each([
    ['120', 120],
    [' 0 ', 0],
    ['Tue, 15 Dec 2026 12:02:00 GMT', 120],
    ['Tue, 15 Dec 2026 11:00:00 GMT', 0],
    ['Tue, 15 Dec 2026 11:59:60 GMT', 0],
    ['Tuesday, 15-Dec-26 12:02:00 GMT', 120],
    ['Tue Dec 15 12:02:00 2026', 120],
    ['Wed Dec  1 12:00:00 2027', 351 * 86_400],
    ['Wed, 15 Dec 2027 12:00:00 GMT', 365 * 86_400],
    ['31536001', 31_536_001],
    ['9'.repeat(400), RETRY_AFTER_REPRESENTABLE_S],
    ['Tue, 31 Feb 2026 12:00:00 GMT', undefined],
    ['Tue, 15 Dec 2026 24:00:00 GMT', undefined],
    ['Tue, 15 Dec 2026 12:02:00', undefined],
    ['Tue, 15 Dec 2026 12:02:00 -0500', undefined],
    ['2026-12-15T12:02:00Z', undefined],
    ['+120', undefined],
    ['1e3', undefined],
    ['0x10', undefined],
    ['Infinity', undefined],
    ['-5', undefined],
    ['1.5', undefined],
    ['pronto', undefined],
    ['', undefined],
    [null, undefined],
  ])('lee Retry-After %j como %s segundos', function (valor, segundos) {
    expect(segundosDeRetryAfter(valor, Date.UTC(2026, 11, 15, 12))).toBe(segundos);
  });

  it('una fecha obsoleta de dos dígitos a más de 50 años es del siglo pasado', function () {
    const ahora = Date.UTC(2026, 11, 15, 12);
    expect(segundosDeRetryAfter('Friday, 15-Dec-77 12:00:00 GMT', ahora)).toBe(0);
    expect(segundosDeRetryAfter('Tuesday, 15-Dec-76 12:00:00 GMT', ahora)).toBeGreaterThan(0);
  });

  it('el ámbito del plazo es una huella estable que distingue el tipo y no revela el identificador', function () {
    const cuenta = ambitoDePlazo({ tipo: 'cuenta', identificador: 'cuenta-ficticia' });
    expect(cuenta).toEqual(ambitoDePlazo({ tipo: 'cuenta', identificador: 'cuenta-ficticia' }));
    expect(cuenta.huella).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(cuenta)).not.toContain('cuenta-ficticia');
    for (const otro of [
      { tipo: 'credencial' as const, identificador: 'cuenta-ficticia' },
      { tipo: 'cuenta' as const, identificador: 'otra-cuenta' },
    ]) {
      expect(ambitoDePlazo(otro).huella).not.toBe(cuenta.huella);
    }
  });

  it('el proveedor queda sin configurar si no se elige canal', function () {
    expect(crearCorreoTransaccional(undefined, 'production')).toBeInstanceOf(CorreoNoConfigurado);
    expect(crearCorreoTransaccional('  ', 'development')).toBeInstanceOf(CorreoNoConfigurado);
  });

  it('el canal buzon_local exige desarrollo o pruebas', function () {
    expect(crearCorreoTransaccional('buzon_local', 'test')).toBeInstanceOf(BuzonLocalCorreo);
    expect(function () {
      return crearCorreoTransaccional('buzon_local', 'production');
    }).toThrow(MENSAJE_BUZON_SOLO_LOCAL);
    expect(function () {
      return crearCorreoTransaccional('buzon_local', undefined);
    }).toThrow(MENSAJE_BUZON_SOLO_LOCAL);
  });

  it.each(['smtp', 'proveedor', 'BUZON_LOCAL'])(
    'rechaza el canal desconocido %s',
    function (canal) {
      expect(function () {
        return crearCorreoTransaccional(canal, 'development');
      }).toThrow(MENSAJE_CANAL_DESCONOCIDO);
    },
  );
});
