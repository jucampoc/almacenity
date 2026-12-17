import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { SesionDeCuenta } from '../../comun/tipos/solicitud-autenticada';
import type { AceptacionesAccesoService } from '../cuentas/aceptaciones-acceso.service';
import { CODIGO_MAXIMO_SESIONES, MENSAJE_MAXIMO_SESIONES } from './mensajes-sesiones';
import { hashDeSesionCuenta } from './reglas-sesiones';
import type { SesionesCuentaRepository } from './sesiones-cuenta.repository';
import { MaximoSesionesAlcanzado, SesionesCuentaService } from './sesiones-cuenta.service';

function repositorioSimulado() {
  return {
    crear: jest.fn(),
    validar: jest.fn(),
    listarAbiertas: jest.fn(),
    cerrar: jest.fn(),
    cerrarOtras: jest.fn(),
    revocarCuenta: jest.fn(),
    buscarEmpresaPorCodigo: jest.fn(),
  };
}

const TEXTOS = [
  { finalidad: 'terminos', version: 'prueba-1', url: 'https://ejemplo.test/terminos' },
];
const ACEPTACIONES = {
  exigirTextos: function () {
    return TEXTOS;
  },
} as unknown as AceptacionesAccesoService;

const SESION: SesionDeCuenta = {
  id: 4,
  empresaId: 2,
  usuarioId: 7,
  codigoEmpresa: 'bodega',
  seguro: true,
  venceEn: new Date('2027-01-13T12:00:00Z'),
};

describe('SesionesCuentaService', function () {
  it('crea la sesión guardando solo el hash del identificador y una descripción genérica', async function () {
    const repositorio = repositorioSimulado();
    const venceEn = new Date();
    repositorio.crear.mockResolvedValue({ resultado: 'creada', id: 9, venceEn });
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      ACEPTACIONES,
    );
    const creada = await servicio.crear({
      empresaId: 2,
      usuarioId: 7,
      agente: 'Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/133.0',
    });
    expect(creada?.id).toBe(9);
    expect(creada?.venceEn).toBe(venceEn);
    const datos = (repositorio.crear.mock.calls as unknown[][])[0][0];
    expect(datos).toEqual({
      empresaId: 2,
      usuarioId: 7,
      identificadorHash: hashDeSesionCuenta(creada!.identificador),
      descripcion: 'Firefox en Windows',
      aceptaciones: { textos: TEXTOS, recibidas: undefined },
    });
    expect(JSON.stringify(datos)).not.toContain(creada!.identificador);
  });

  it('rechaza la sexta sesión con 409 y explica cómo cerrar una, sin cerrar ninguna', async function () {
    const repositorio = repositorioSimulado();
    repositorio.crear.mockResolvedValue({ resultado: 'maximo' });
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      ACEPTACIONES,
    );
    const error = (await servicio.crear({ empresaId: 2, usuarioId: 7 }).catch(function (
      fallo: unknown,
    ) {
      return fallo;
    })) as MaximoSesionesAlcanzado;
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({
      message: MENSAJE_MAXIMO_SESIONES,
      codigo: CODIGO_MAXIMO_SESIONES,
    });
    expect(MENSAJE_MAXIMO_SESIONES).toContain('cierra una');
    expect(repositorio.cerrar).not.toHaveBeenCalled();
    expect(repositorio.cerrarOtras).not.toHaveBeenCalled();
  });

  it('no crea sesión para una cuenta inactiva o inexistente', async function () {
    const repositorio = repositorioSimulado();
    repositorio.crear.mockResolvedValue({ resultado: 'cuenta_no_vigente' });
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      ACEPTACIONES,
    );
    await expect(servicio.crear({ empresaId: 2, usuarioId: 7 })).resolves.toBeNull();
  });

  it('no consulta la base con identificadores mal formados', async function () {
    const repositorio = repositorioSimulado();
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      ACEPTACIONES,
    );
    await expect(servicio.validar(2, 'no-es-un-identificador')).resolves.toBeNull();
    await expect(servicio.validar(2, undefined)).resolves.toBeNull();
    expect(repositorio.validar).not.toHaveBeenCalled();
  });

  it('marca la sesión actual en la lista de sesiones propias', async function () {
    const repositorio = repositorioSimulado();
    const fecha = new Date();
    repositorio.listarAbiertas.mockResolvedValue([
      { id: 4, descripcion: null, creadaEn: fecha, ultimaActividadEn: fecha, venceEn: fecha },
      {
        id: 5,
        descripcion: 'Chrome en Android',
        creadaEn: fecha,
        ultimaActividadEn: fecha,
        venceEn: fecha,
      },
    ]);
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      ACEPTACIONES,
    );
    const lista = await servicio.listar(SESION);
    expect(repositorio.listarAbiertas).toHaveBeenCalledWith(2, 7);
    expect(
      lista.map(function (sesion) {
        return [sesion.id, sesion.actual];
      }),
    ).toEqual([
      [4, true],
      [5, false],
    ]);
  });

  it('cerrar una sesión ajena o ya cerrada responde 404', async function () {
    const repositorio = repositorioSimulado();
    repositorio.cerrar.mockResolvedValue(false);
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      ACEPTACIONES,
    );
    await expect(servicio.cerrar(SESION, 99)).rejects.toBeInstanceOf(NotFoundException);
    expect(repositorio.cerrar).toHaveBeenCalledWith(2, 7, 99);
  });

  it('indica si se cerró la sesión actual', async function () {
    const repositorio = repositorioSimulado();
    repositorio.cerrar.mockResolvedValue(true);
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      ACEPTACIONES,
    );
    await expect(servicio.cerrar(SESION, 4)).resolves.toEqual({ actual: true });
    await expect(servicio.cerrar(SESION, 5)).resolves.toEqual({ actual: false });
  });

  it('sin textos configurados no crea ni valida sesiones', async function () {
    const repositorio = repositorioSimulado();
    const servicio = new SesionesCuentaService(
      repositorio as unknown as SesionesCuentaRepository,
      {
        exigirTextos: function () {
          throw new ServiceUnavailableException();
        },
      } as unknown as AceptacionesAccesoService,
    );
    await expect(servicio.crear({ empresaId: 2, usuarioId: 7 })).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(servicio.validar(2, 'a'.repeat(43))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(repositorio.crear).not.toHaveBeenCalled();
    expect(repositorio.validar).not.toHaveBeenCalled();
  });
});
