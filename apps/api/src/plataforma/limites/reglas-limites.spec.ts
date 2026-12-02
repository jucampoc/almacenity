import { AlmacenLimitesMemoria } from './almacen-limites-memoria';
import { crearAlmacenLimites } from './almacen-limites.provider';
import type { ConfigService } from '@nestjs/config';
import {
  claveDeIdentificador,
  claveDeIp,
  esperaRestanteMs,
  FALLOS_POR_IDENTIFICADOR,
  VENTANA_FALLOS_PLATAFORMA_MS,
} from './reglas-limites';
import { leerFallosPorIp } from './limites-plataforma.service';

const VENTANA = VENTANA_FALLOS_PLATAFORMA_MS;

function configuracion(valores: Record<string, string | undefined>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

describe('reglas de límites de plataforma', function () {
  it('las claves llevan el prefijo propio de plataforma', function () {
    expect(claveDeIdentificador('correo', 'a@b.co')).toBe('plataforma:correo:a@b.co');
    expect(claveDeIdentificador('operador', '7')).toBe('plataforma:operador:7');
    expect(claveDeIp('10.0.0.1')).toBe('plataforma:ip:10.0.0.1');
  });

  it('demoras progresivas antes del límite y espera hasta el fin de la ventana al llegar a él', function () {
    const inicio = 1_000_000;
    function espera(fallos: number, ahora: number) {
      return esperaRestanteMs(
        { fallos, inicio, ultimo: inicio + 10 },
        FALLOS_POR_IDENTIFICADOR,
        VENTANA,
        true,
        ahora,
      );
    }
    expect(espera(1, inicio + 10)).toBe(0);
    expect(espera(2, inicio + 10)).toBe(0);
    expect(espera(3, inicio + 10)).toBe(1_000);
    expect(espera(4, inicio + 10)).toBe(2_000);
    expect(espera(4, inicio + 2_010)).toBe(0);
    expect(espera(5, inicio + 60_000)).toBe(VENTANA - 60_000);
    expect(espera(5, inicio + VENTANA)).toBe(0);
    expect(esperaRestanteMs(null, 5, VENTANA, true, inicio)).toBe(0);
  });

  it('el límite por IP no tiene demoras previas', function () {
    const registro = { fallos: 29, inicio: 0, ultimo: 10 };
    expect(esperaRestanteMs(registro, 30, VENTANA, false, 11)).toBe(0);
    expect(esperaRestanteMs({ ...registro, fallos: 30 }, 30, VENTANA, false, 11)).toBe(
      VENTANA - 11,
    );
  });

  it('el almacén en memoria cuenta dentro de la ventana y se libera al pasarla', async function () {
    let ahora = 0;
    const almacen = new AlmacenLimitesMemoria(function () {
      return ahora;
    });
    await almacen.registrarFallo('k', VENTANA);
    ahora = 5_000;
    expect(await almacen.registrarFallo('k', VENTANA)).toEqual({
      fallos: 2,
      inicio: 0,
      ultimo: 5_000,
    });
    ahora = VENTANA;
    expect(await almacen.consultar('k', VENTANA)).toBeNull();
    expect(await almacen.registrarFallo('k', VENTANA)).toEqual({
      fallos: 1,
      inicio: VENTANA,
      ultimo: VENTANA,
    });
    await almacen.borrar('k');
    expect(await almacen.consultar('k', VENTANA)).toBeNull();
  });

  it('producción no tiene almacén en memoria; desarrollo y pruebas sí', function () {
    expect(crearAlmacenLimites(configuracion({ NODE_ENV: 'production' }))).toBeNull();
    expect(crearAlmacenLimites(configuracion({ NODE_ENV: 'test' }))).toBeInstanceOf(
      AlmacenLimitesMemoria,
    );
  });

  it('el límite por IP es configurable y no baja del límite por identificador', function () {
    expect(leerFallosPorIp(undefined)).toBe(30);
    expect(leerFallosPorIp('')).toBe(30);
    expect(leerFallosPorIp('100')).toBe(100);
    expect(function () {
      leerFallosPorIp('4');
    }).toThrow();
    expect(function () {
      leerFallosPorIp('diez');
    }).toThrow();
  });
});
