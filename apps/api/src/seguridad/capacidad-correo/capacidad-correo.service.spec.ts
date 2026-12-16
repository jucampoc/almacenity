import type { ConfigService } from '@nestjs/config';
import type { AlertasService } from '../../comun/alertas/alertas.service';
import { AlmacenLimitesMemoria } from '../../plataforma/limites/almacen-limites-memoria';
import {
  CapacidadAgotada,
  CapacidadCorreoService,
  type ReservaCapacidad,
} from './capacidad-correo.service';
import {
  MENSAJE_CAPACIDAD_OBLIGATORIA,
  MENSAJE_EXCEDENTE_INVALIDO,
  VENTANA_CAPACIDAD_GLOBAL_MS,
} from './reglas-capacidad-correo';

const HORA_MS = 60 * 60_000;
const OPERACIONES = ['registro_cliente', 'restablecimiento_contrasena', 'reclamo_perfil'];

function configuracion(valores: Record<string, string>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

function crear(global?: string, excedente?: string, extra: Record<string, string> = {}) {
  const reloj = { ahora: 0 };
  const emitirAgrupada = jest.fn();
  const servicio = new CapacidadCorreoService(
    new AlmacenLimitesMemoria(function () {
      return reloj.ahora;
    }),
    { emitirAgrupada } as unknown as AlertasService,
    configuracion({
      ...(global ? { CORREO_CAPACIDAD_GLOBAL_POR_HORA: global } : {}),
      ...(excedente ? { CORREO_CAPACIDAD_EXCEDENTE_POR_HORA: excedente } : {}),
      ...extra,
    }),
  );
  return { servicio, reloj, emitirAgrupada };
}

function reserva(cambios: Partial<ReservaCapacidad> = {}): ReservaCapacidad {
  const empresa = cambios.empresa ?? '1';
  return {
    operacion: 'restablecimiento_contrasena',
    clave: `empresa:${empresa}`,
    limite: 2,
    ventanaMs: HORA_MS,
    destinatario: 'ana@a.co',
    admiteExcedente: true,
    enviaCorreo: true,
    ...cambios,
    empresa,
  };
}

async function admitidas(servicio: CapacidadCorreoService, reservas: ReservaCapacidad[]) {
  const resultados = await Promise.allSettled(
    reservas.map(function (una) {
      return servicio.reservar(una);
    }),
  );
  return resultados.map(function (resultado) {
    return resultado.status === 'fulfilled';
  });
}

describe('CapacidadCorreoService (D229)', function () {
  it('quien repite agota la capacidad común, pero no la de quien todavía no la ha usado', async function () {
    const { servicio, emitirAgrupada } = crear('100', '50');
    expect(await admitidas(servicio, [reserva(), reserva(), reserva()])).toEqual([
      true,
      true,
      false,
    ]);
    await servicio.reservar(reserva({ destinatario: 'beto@a.co' }));
    expect(await admitidas(servicio, [reserva({ destinatario: 'beto@a.co' })])).toEqual([false]);
    expect(emitirAgrupada).toHaveBeenCalledWith('limite_operacion_alcanzado', {
      operacion: 'restablecimiento_contrasena',
      dimension: 'capacidad_empresa',
      umbral: 2,
    });
  });

  it('con origen, también exige que esa IP no haya usado la capacidad', async function () {
    const { servicio } = crear('100', '50');
    const desde = function (origen: string, destinatario: string) {
      return reserva({ origen, destinatario });
    };
    await admitidas(servicio, [desde('ip-1', 'a'), desde('ip-1', 'b')]);
    expect(
      await admitidas(servicio, [desde('ip-1', 'c'), desde('ip-2', 'd'), desde('ip-2', 'e')]),
    ).toEqual([false, true, false]);
  });

  it('el excedente y el total tienen tope, y el excedente de una empresa no toca la capacidad de otra', async function () {
    const { servicio, emitirAgrupada } = crear('6', '2');
    const deA = Array.from({ length: 10 }, function (_valor, indice) {
      return reserva({ destinatario: `${indice}@a.co` });
    });
    expect(
      (await admitidas(servicio, deA)).filter(function (admitida) {
        return admitida;
      }),
    ).toHaveLength(4);
    const deB = [0, 1].map(function (indice) {
      return reserva({ empresa: '2', destinatario: `${indice}@b.co` });
    });
    expect(await admitidas(servicio, deB)).toEqual([true, true]);
    expect(await admitidas(servicio, [reserva({ empresa: '3' })])).toEqual([false]);
    const dimensiones = emitirAgrupada.mock.calls.map(function ([, datos]) {
      return (datos as { dimension: string }).dimension;
    });
    expect(dimensiones).toContain('capacidad_excedente');
    expect(dimensiones).toContain('capacidad_global');
  });

  it('sin excedente configurado, o si la operación no lo admite, el tope de la empresa es firme', async function () {
    for (const [servicio, admiteExcedente] of [
      [crear().servicio, true],
      [crear('100', '50').servicio, false],
    ] as const) {
      const pedidos = ['a', 'b', 'c'].map(function (destinatario) {
        return reserva({ destinatario, admiteExcedente });
      });
      expect(await admitidas(servicio, pedidos)).toEqual([true, true, false]);
    }
  });

  it('cada destinatario usa un solo excedente por empresa y operación en 24 horas (D232 y D234)', async function () {
    const { servicio, reloj } = crear('100', '50');
    const simultaneas = function (empresa: string, operacion: string) {
      return admitidas(
        servicio,
        Array.from({ length: 10 }, function (_valor, indice) {
          return reserva({
            empresa,
            operacion,
            limite: 0,
            destinatario: `${' '.repeat(indice)}${indice % 2 ? 'ANA@a.co' : 'ana@a.co'}`,
          });
        }),
      );
    };
    const una = [true, ...Array<boolean>(9).fill(false)];
    const ninguna = Array<boolean>(10).fill(false);
    for (const empresa of ['1', '2']) {
      for (const operacion of OPERACIONES) {
        expect(await simultaneas(empresa, operacion)).toEqual(una);
      }
    }
    expect(await admitidas(servicio, [reserva({ limite: 0, destinatario: 'beto@a.co' })])).toEqual([
      true,
    ]);
    reloj.ahora += 24 * HORA_MS - 1;
    for (const empresa of ['1', '2']) {
      for (const operacion of OPERACIONES) {
        expect(await simultaneas(empresa, operacion)).toEqual(ninguna);
      }
    }
    reloj.ahora += 1 + HORA_MS;
    expect(await simultaneas('1', OPERACIONES[0])).toEqual(una);
  });

  it('el total global limita los excedentes de un mismo destinatario entre empresas (D234)', async function () {
    const { servicio, emitirAgrupada } = crear('4', '3');
    await servicio.reservarGlobal('separacion_perfil');
    await servicio.reservarGlobal('separacion_perfil');
    const enEmpresas = ['1', '2', '3'].map(function (empresa) {
      return reserva({ empresa, limite: 0 });
    });
    expect(await admitidas(servicio, enEmpresas)).toEqual([true, true, false]);
    expect(emitirAgrupada).toHaveBeenCalledWith('limite_operacion_alcanzado', {
      operacion: 'restablecimiento_contrasena',
      dimension: 'capacidad_global',
      umbral: 4,
    });
  });

  it('si el excedente común o el total global lo rechazan, el destinatario conserva su cupo (D232)', async function () {
    for (const [global, excedente, previas] of [
      ['3', '2', 3],
      ['10', '1', 0],
    ] as const) {
      const { servicio, reloj } = crear(global, excedente);
      for (let vez = 0; vez < previas; vez += 1) {
        await servicio.reservarGlobal('separacion_perfil');
      }
      if (previas === 0) {
        await servicio.reservar(reserva({ limite: 0, destinatario: 'beto@a.co' }));
      }
      expect(await admitidas(servicio, [reserva({ limite: 0 })])).toEqual([false]);
      reloj.ahora += HORA_MS;
      expect(await admitidas(servicio, [reserva({ limite: 0 })])).toEqual([true]);
    }
  });

  it('lo que no envía correo no gasta el total, y la ventana termina', async function () {
    const { servicio, reloj } = crear('2', '1');
    await admitidas(servicio, [
      reserva({ enviaCorreo: false, limite: 100 }),
      reserva({ enviaCorreo: false, limite: 100 }),
    ]);
    await servicio.reservarGlobal('separacion_perfil');
    await servicio.reservarGlobal('separacion_perfil');
    const error: unknown = await servicio.reservarGlobal('separacion_perfil').catch(function (
      fallo: unknown,
    ) {
      return fallo;
    });
    expect(error).toBeInstanceOf(CapacidadAgotada);
    expect((error as CapacidadAgotada).segundos).toBe(3600);
    reloj.ahora += VENTANA_CAPACIDAD_GLOBAL_MS;
    await servicio.reservarGlobal('separacion_perfil');
  });

  it('en producción exige los dos valores, y el excedente siempre es menor que el total', function () {
    for (const valores of [[], ['10'], [undefined, '5']] as [string?, string?][]) {
      expect(function () {
        return crear(valores[0], valores[1], { NODE_ENV: 'production' });
      }).toThrow(MENSAJE_CAPACIDAD_OBLIGATORIA);
    }
    expect(function () {
      return crear('5', '5');
    }).toThrow(MENSAJE_EXCEDENTE_INVALIDO);
    expect(crear('6', '5', { NODE_ENV: 'production' }).servicio.capacidad).toEqual({
      global: 6,
      excedente: 5,
    });
  });
});
