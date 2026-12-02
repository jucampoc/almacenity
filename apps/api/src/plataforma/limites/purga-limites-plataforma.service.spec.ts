import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type {
  ClientePlataforma,
  ConexionPlataformaService,
} from '../conexion/conexion-plataforma.service';
import {
  ESPERA_PRIMERA_PURGA_LIMITES_MS,
  INTERVALO_PURGA_LIMITES_MS,
  LOTE_PURGA_LIMITES,
  MAXIMO_LOTES_PURGA_LIMITES,
  MENSAJE_PURGA_LIMITES_FALLIDA,
  PURGA_LIMITES_DESACTIVADA,
  PurgaLimitesPlataformaService,
  VARIABLE_PURGA_LIMITES,
} from './purga-limites-plataforma.service';
import { ALMACEN_MEMORIA, VARIABLE_ALMACEN_LIMITES } from './almacen-limites.provider';

function preparar(
  respuestas: (number | Error)[],
  url: string | undefined = 'postgresql://x/y',
  purga: string | undefined = undefined,
  almacen: string | undefined = undefined,
) {
  const consultas: { texto: string; valores: unknown[] }[] = [];
  const cliente = {
    $queryRaw: function (partes: TemplateStringsArray, ...valores: unknown[]) {
      consultas.push({ texto: partes.join('?'), valores });
      const respuesta = respuestas.length > 1 ? respuestas.shift() : respuestas[0];
      return respuesta instanceof Error
        ? Promise.reject(respuesta)
        : Promise.resolve([{ borradas: respuesta }]);
    },
  } as unknown as ClientePlataforma;
  const conexion = {
    ejecutar: function (operacion: (cliente: ClientePlataforma) => Promise<unknown>) {
      return operacion(cliente);
    },
  } as unknown as ConexionPlataformaService;
  const configuracion = {
    get: function (variable: string) {
      if (variable === VARIABLE_PURGA_LIMITES) {
        return purga;
      }
      if (variable === VARIABLE_ALMACEN_LIMITES) {
        return almacen;
      }
      return url;
    },
  } as unknown as ConfigService;
  return { servicio: new PurgaLimitesPlataformaService(conexion, configuracion), consultas };
}

describe('PurgaLimitesPlataformaService', function () {
  afterEach(function () {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('purga por lotes hasta que un lote no se llena', async function () {
    const { servicio, consultas } = preparar([LOTE_PURGA_LIMITES, LOTE_PURGA_LIMITES, 7]);

    expect(await servicio.purgar()).toBe(2 * LOTE_PURGA_LIMITES + 7);
    expect(consultas).toHaveLength(3);
    expect(consultas[0].texto).toContain('public.purgar_limites_plataforma(');
    expect(consultas[0].valores).toEqual([LOTE_PURGA_LIMITES]);
  });

  it('no supera el máximo de lotes por ejecución', async function () {
    const { servicio, consultas } = preparar([LOTE_PURGA_LIMITES]);

    expect(await servicio.purgar()).toBe(MAXIMO_LOTES_PURGA_LIMITES * LOTE_PURGA_LIMITES);
    expect(consultas).toHaveLength(MAXIMO_LOTES_PURGA_LIMITES);
  });

  it('dos purgas simultáneas comparten la misma ejecución', async function () {
    const { servicio, consultas } = preparar([3]);

    const [primera, segunda] = await Promise.all([servicio.purgar(), servicio.purgar()]);

    expect([primera, segunda]).toEqual([3, 3]);
    expect(consultas).toHaveLength(1);
  });

  it('un fallo registra solo un aviso fijo, sin el error', async function () {
    const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { servicio } = preparar([new Error('fallo con postgresql://u:clave@h/b')]);

    expect(await servicio.purgarSinFallar()).toBe(0);
    expect(aviso.mock.calls).toEqual([[MENSAJE_PURGA_LIMITES_FALLIDA]]);
  });

  it('programa la primera purga y luego una cada hora, y las cancela al cerrar', async function () {
    jest.useFakeTimers();
    const { servicio, consultas } = preparar([0]);

    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(ESPERA_PRIMERA_PURGA_LIMITES_MS - 1);
    expect(consultas).toHaveLength(0);
    await jest.advanceTimersByTimeAsync(1);
    expect(consultas).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(
      INTERVALO_PURGA_LIMITES_MS - ESPERA_PRIMERA_PURGA_LIMITES_MS,
    );
    expect(consultas).toHaveLength(2);
    await servicio.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(2 * INTERVALO_PURGA_LIMITES_MS);
    expect(consultas).toHaveLength(2);
  });

  it('sin la conexión de plataforma configurada no programa nada', async function () {
    jest.useFakeTimers();
    const { servicio, consultas } = preparar([0], '');

    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(2 * INTERVALO_PURGA_LIMITES_MS);

    expect(consultas).toHaveLength(0);
  });

  it('con la purga desactivada por configuración no programa nada', async function () {
    jest.useFakeTimers();
    const { servicio, consultas } = preparar([0], 'postgresql://x/y', PURGA_LIMITES_DESACTIVADA);

    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(2 * INTERVALO_PURGA_LIMITES_MS);

    expect(consultas).toHaveLength(0);
  });

  it('con el almacén de límites en memoria no programa nada', async function () {
    jest.useFakeTimers();
    const { servicio, consultas } = preparar([0], 'postgresql://x/y', undefined, ALMACEN_MEMORIA);

    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(2 * INTERVALO_PURGA_LIMITES_MS);

    expect(consultas).toHaveLength(0);
  });
});
