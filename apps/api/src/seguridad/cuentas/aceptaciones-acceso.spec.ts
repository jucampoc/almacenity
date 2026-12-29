import { ServiceUnavailableException } from '@nestjs/common';
import { CODIGO_ACEPTACIONES_PENDIENTES, type TextoLegal } from '@almacenity/tipos';
import type { Transaccion } from '../seguridad.repository';
import {
  completarAceptaciones,
  textosPendientes,
  type AceptacionesAccesoRepository,
} from './aceptaciones-acceso.repository';
import { AceptacionesAccesoService } from './aceptaciones-acceso.service';
import { AceptacionesPendientes } from './aceptaciones-pendientes';
import { MENSAJE_ACEPTACIONES_PENDIENTES, MENSAJE_TEXTOS_CAMBIARON } from './mensajes-cuentas';
import type { TextosLegalesService } from './textos-legales';

const CUENTA = { empresaId: 4, usuarioId: 9 };
const TERMINOS: TextoLegal = {
  finalidad: 'terminos',
  version: 'prueba-2',
  url: 'https://ejemplo.test/terminos',
};
const AVISO: TextoLegal = {
  finalidad: 'aviso_tratamiento',
  version: 'prueba-a',
  url: 'https://ejemplo.test/aviso',
};
const TEXTOS = [TERMINOS, AVISO];
const ACEPTADAS = { terminos: 'prueba-2', avisoTratamiento: 'prueba-a' };

function transaccion(aceptadas: { finalidad: string; version: string }[]) {
  const simulada = {
    $queryRaw: jest.fn().mockResolvedValue(aceptadas),
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  return { simulada, tx: simulada as unknown as Transaccion };
}

function valoresInsertados(simulada: { $executeRaw: jest.Mock }) {
  return (simulada.$executeRaw.mock.calls as unknown[][]).map(function (llamada) {
    return llamada.slice(1);
  });
}

async function rechazo(promesa: Promise<unknown>): Promise<AceptacionesPendientes> {
  const error: unknown = await promesa.catch(function (fallo: unknown) {
    return fallo;
  });
  expect(error).toBeInstanceOf(AceptacionesPendientes);
  return error as AceptacionesPendientes;
}

describe('aceptaciones del acceso central', function () {
  it('sin aceptaciones quedan pendientes los dos textos y se registran con su versión', async function () {
    const { simulada, tx } = transaccion([]);
    await expect(textosPendientes(tx, CUENTA, TEXTOS)).resolves.toEqual(TEXTOS);

    await completarAceptaciones(tx, CUENTA, { textos: TEXTOS, recibidas: ACEPTADAS });
    expect(valoresInsertados(simulada)).toEqual([
      [4, 9, 'terminos', 'prueba-2'],
      [4, 9, 'aviso_tratamiento', 'prueba-a'],
    ]);
  });

  it('con las dos versiones vigentes no pide ni registra nada', async function () {
    const { simulada, tx } = transaccion([
      { finalidad: 'terminos', version: 'prueba-1' },
      { finalidad: 'terminos', version: 'prueba-2' },
      { finalidad: 'aviso_tratamiento', version: 'prueba-a' },
    ]);
    await completarAceptaciones(tx, CUENTA, { textos: TEXTOS });
    expect(simulada.$executeRaw).not.toHaveBeenCalled();
  });

  it('con una versión desactualizada solo pide y registra ese texto', async function () {
    const { simulada, tx } = transaccion([
      { finalidad: 'terminos', version: 'prueba-1' },
      { finalidad: 'aviso_tratamiento', version: 'prueba-a' },
    ]);
    const error = await rechazo(completarAceptaciones(tx, CUENTA, { textos: TEXTOS }));
    expect(error.getResponse()).toMatchObject({
      codigo: CODIGO_ACEPTACIONES_PENDIENTES,
      message: MENSAJE_ACEPTACIONES_PENDIENTES,
      textos: [TERMINOS],
    });
    await completarAceptaciones(tx, CUENTA, {
      textos: TEXTOS,
      recibidas: { terminos: 'prueba-2' },
    });
    expect(valoresInsertados(simulada)).toEqual([[4, 9, 'terminos', 'prueba-2']]);
  });

  it('la misma versión de una finalidad no sirve para la otra', async function () {
    const { tx } = transaccion([{ finalidad: 'aviso_tratamiento', version: 'prueba-2' }]);
    await expect(textosPendientes(tx, CUENTA, [TERMINOS])).resolves.toEqual([TERMINOS]);
  });

  it.each([
    ['ninguna', undefined, MENSAJE_ACEPTACIONES_PENDIENTES],
    ['solo una', { terminos: 'prueba-2' }, MENSAJE_ACEPTACIONES_PENDIENTES],
    ['una versión anterior', { ...ACEPTADAS, terminos: 'prueba-1' }, MENSAJE_TEXTOS_CAMBIARON],
  ])('al recibir %s no registra ninguna', async function (_caso, recibidas, mensaje) {
    const { simulada, tx } = transaccion([]);
    const error = await rechazo(completarAceptaciones(tx, CUENTA, { textos: TEXTOS, recibidas }));
    expect(error.getResponse()).toMatchObject({ message: mensaje, textos: TEXTOS });
    expect(simulada.$executeRaw).not.toHaveBeenCalled();
  });

  it('sin textos configurados responde 503 sin consultar la base', async function () {
    const repositorio = { pendientes: jest.fn() };
    const servicio = new AceptacionesAccesoService(
      { textos: null, permitePruebasSinTextos: false } as unknown as TextosLegalesService,
      repositorio as unknown as AceptacionesAccesoRepository,
    );
    await expect(servicio.exigir(CUENTA, ACEPTADAS)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(repositorio.pendientes).not.toHaveBeenCalled();
  });

  it('en desarrollo permite acceso de prueba sin textos legales configurados', async function () {
    const repositorio = { pendientes: jest.fn().mockResolvedValue([]) };
    const servicio = new AceptacionesAccesoService(
      { textos: null, permitePruebasSinTextos: true } as unknown as TextosLegalesService,
      repositorio as unknown as AceptacionesAccesoRepository,
    );
    expect(servicio.exigirTextos()).toEqual([]);
    await expect(servicio.exigir(CUENTA)).resolves.toBeUndefined();
    expect(repositorio.pendientes).toHaveBeenCalledWith(CUENTA, []);
  });
});
