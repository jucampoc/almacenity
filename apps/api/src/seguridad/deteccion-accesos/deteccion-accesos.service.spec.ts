import type { ConfigService } from '@nestjs/config';
import type { AlertasService } from '../../comun/alertas/alertas.service';
import { AlmacenLimitesMemoria } from '../../plataforma/limites/almacen-limites-memoria';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import { DeteccionAccesosService, type AccesoObservado } from './deteccion-accesos.service';
import type { DeteccionesAccesoRepository } from './detecciones-acceso.repository';
import { leerUmbralesDeteccion } from './reglas-deteccion-accesos';

const COMPLETA: Record<string, string> = {
  DETECCION_BLOQUEOS_VENTANA_MINUTOS: '60',
  DETECCION_BLOQUEOS_POR_CUENTA: '2',
  DETECCION_VENTANA_MINUTOS: '30',
  DETECCION_IDENTIFICADORES_POR_ORIGEN: '3',
  DETECCION_ORIGENES_POR_EMPRESA: '4',
};

function configuracion(valores: Record<string, string>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

function crear(valores: Record<string, string> = COMPLETA) {
  const reloj = { ahora: 0 };
  const almacen = new AlmacenLimitesMemoria(function () {
    return reloj.ahora;
  });
  const sumar = jest.fn().mockResolvedValue(undefined);
  const emitirAgrupada = jest.fn();
  const tareas = new TareasCuentasService({
    emitirAgrupada: jest.fn(),
  } as unknown as AlertasService);
  const servicio = new DeteccionAccesosService(
    almacen,
    { sumar } as unknown as DeteccionesAccesoRepository,
    { emitirAgrupada } as unknown as AlertasService,
    tareas,
    configuracion(valores),
  );
  async function observar(cambios: Partial<AccesoObservado> = {}) {
    servicio.observar({
      operacion: 'inicio_sesion',
      ip: '10.0.0.1',
      empresa: 'bodega',
      identificador: 'ana@bodega.co',
      bloqueada: false,
      ...cambios,
    });
    await tareas.esperar();
  }
  function detectadas(): string[] {
    return sumar.mock.calls.map(function ([tipo]) {
      return tipo as string;
    });
  }
  return { almacen, reloj, observar, detectadas, emitirAgrupada, sumar };
}

describe('DeteccionAccesosService', function () {
  it('cuenta cada bloqueo y alerta cuando se repite el de la misma cuenta (D227)', async function () {
    const { observar, detectadas, emitirAgrupada, reloj } = crear();
    await observar({ bloqueada: true });
    await observar({ bloqueada: true, identificador: 'otra@bodega.co' });
    expect(emitirAgrupada).not.toHaveBeenCalled();
    reloj.ahora += 16 * 60_000;
    await observar({ bloqueada: true });
    expect(detectadas()).toEqual([
      'bloqueo_cuenta',
      'bloqueo_cuenta',
      'bloqueo_cuenta',
      'bloqueos_repetidos',
    ]);
    expect(emitirAgrupada.mock.calls).toEqual([
      ['deteccion_acceso', { tipo: 'bloqueos_repetidos', operacion: 'inicio_sesion', umbral: 2 }],
    ]);
  });

  it('detecta muchos identificadores distintos desde una IP, una vez por ventana (D230)', async function () {
    const { observar, detectadas, reloj } = crear();
    for (let vez = 0; vez < 10; vez += 1) {
      await observar();
    }
    expect(detectadas()).toEqual([]);
    for (let indice = 0; indice < 10; indice += 1) {
      await observar({ identificador: `${indice}@bodega.co`, empresa: `empresa-${indice}` });
    }
    expect(detectadas()).toEqual(['identificadores_por_origen']);
    reloj.ahora += 30 * 60_000;
    for (let indice = 0; indice < 3; indice += 1) {
      await observar({ identificador: `${indice}@bodega.co` });
    }
    expect(detectadas()).toHaveLength(2);
  });

  it('detecta muchos orígenes contra una empresa, aunque cada uno falle una vez (D230)', async function () {
    const { observar, detectadas } = crear();
    for (let indice = 0; indice < 3; indice += 1) {
      await observar({ ip: `ip-${indice}`, identificador: `${indice}@bodega.co` });
      await observar({ ip: `otra-${indice}`, empresa: 'vecina' });
    }
    expect(detectadas()).toEqual([]);
    await observar({ ip: 'ip-3', identificador: '3@bodega.co' });
    expect(detectadas()).toEqual(['origenes_por_empresa']);
  });

  it('las alertas no llevan correos, direcciones IP ni empresas', async function () {
    const { observar, emitirAgrupada } = crear();
    for (let indice = 0; indice < 5; indice += 1) {
      await observar({
        bloqueada: true,
        ip: `10.9.9.${indice}`,
        identificador: 'ana@bodega.co',
      });
    }
    const texto = JSON.stringify(emitirAgrupada.mock.calls);
    expect(texto).toContain('origenes_por_empresa');
    for (const dato of ['ana@', 'bodega', '10.9.9']) {
      expect(texto).not.toContain(dato);
    }
  });

  it('sin umbrales solo cuenta los bloqueos', async function () {
    const { observar, detectadas, almacen } = crear({});
    const contar = jest.spyOn(almacen, 'contar');
    await observar();
    await observar({ bloqueada: true });
    expect(detectadas()).toEqual(['bloqueo_cuenta']);
    expect(contar).not.toHaveBeenCalled();
  });

  it('si la detección falla, quien intenta entrar no lo nota y queda una alerta', async function () {
    const { observar, sumar, emitirAgrupada } = crear();
    sumar.mockRejectedValue(new Error('base caída'));
    await observar({ bloqueada: true });
    expect(emitirAgrupada).toHaveBeenCalledWith('limitador_no_disponible', {
      operacion: 'deteccion_accesos',
    });
  });

  it('los umbrales son configuración: en producción son obligatorios y no se aceptan a medias', function () {
    expect(leerUmbralesDeteccion(configuracion({}))).toEqual({ repetidos: null, repartidos: null });
    expect(function () {
      return leerUmbralesDeteccion(configuracion({ NODE_ENV: 'production' }));
    }).toThrow('calibrados con métricas');
    expect(function () {
      return leerUmbralesDeteccion(configuracion({ DETECCION_BLOQUEOS_POR_CUENTA: '2' }));
    }).toThrow('DETECCION_BLOQUEOS_VENTANA_MINUTOS');
    for (const [variable, valor] of [
      ['DETECCION_BLOQUEOS_VENTANA_MINUTOS', '30'],
      ['DETECCION_VENTANA_MINUTOS', '1441'],
      ['DETECCION_IDENTIFICADORES_POR_ORIGEN', '1'],
      ['DETECCION_ORIGENES_POR_EMPRESA', 'muchos'],
    ]) {
      expect(function () {
        return leerUmbralesDeteccion(configuracion({ ...COMPLETA, [variable]: valor }));
      }).toThrow(variable);
    }
    expect(
      leerUmbralesDeteccion(configuracion({ ...COMPLETA, NODE_ENV: 'production' })).repartidos,
    ).toEqual({ identificadores: 3, origenes: 4, ventanaMs: 30 * 60_000 });
  });
});
