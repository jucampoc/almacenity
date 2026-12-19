import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import type { EmpresasPlataformaService } from '../empresas/empresas-plataforma.service';
import type { SuscripcionesPlataformaRepository } from './suscripciones-plataforma.repository';
import { SuscripcionesPlataformaService } from './suscripciones-plataforma.service';

const SESION = { identificador: 'sesion', operadorId: 1 } as unknown as SesionPlataformaActual;
const CONTRATO = { planId: 2, contratadaEl: '2026-12-01', precioEsperado: 10 };
const REEMPLAZO = { ...CONTRATO, suscripcionId: 7, motivo: ' Cambio ' };
const COBRO = {
  suscripcionId: 7,
  periodoDesde: '2026-12-01',
  montoCop: 10,
  fechaPago: '2026-12-01',
  referencia: ' Recibo ',
  claveIdempotencia: '0b6f9c1e-2d3a-4b5c-8d7e-9f0a1b2c3d4e',
};

function servicio(
  repositorio: Partial<SuscripcionesPlataformaRepository>,
  obtener: jest.Mock = jest.fn(),
) {
  return new SuscripcionesPlataformaService(
    repositorio as SuscripcionesPlataformaRepository,
    { obtener } as unknown as EmpresasPlataformaService,
  );
}

describe('SuscripcionesPlataformaService', function () {
  it('traduce el registro y su repetición', async function () {
    const registrar = jest
      .fn()
      .mockResolvedValueOnce('registrada')
      .mockResolvedValueOnce('sin_cambios');
    const suscripciones = servicio({ registrar });
    await expect(suscripciones.registrar(SESION, 3, CONTRATO)).resolves.toEqual({
      id: 3,
      planId: 2,
      registrada: true,
    });
    await expect(suscripciones.registrar(SESION, 3, CONTRATO)).resolves.toMatchObject({
      registrada: false,
    });
  });

  it.each([
    ['con_suscripcion', ConflictException],
    ['interna', ConflictException],
    ['precio_cambiado', ConflictException],
    ['plan_inexistente', BadRequestException],
    ['fecha_invalida', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('al registrar, %s responde el error que corresponde', async function (resultado, error) {
    const registrar = jest.fn().mockResolvedValue(resultado);
    await expect(servicio({ registrar }).registrar(SESION, 3, CONTRATO)).rejects.toBeInstanceOf(
      error,
    );
  });

  it.each([
    ['sin_suscripcion', ConflictException],
    ['suscripcion_cambiada', ConflictException],
    ['precio_cambiado', ConflictException],
    ['plan_inexistente', BadRequestException],
    ['fecha_invalida', BadRequestException],
    ['invalido', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('al reemplazar, %s responde el error que corresponde', async function (resultado, error) {
    const reemplazar = jest.fn().mockResolvedValue(resultado);
    await expect(servicio({ reemplazar }).reemplazar(SESION, 3, REEMPLAZO)).rejects.toBeInstanceOf(
      error,
    );
  });

  it('reemplaza con el motivo sin espacios sobrantes', async function () {
    const reemplazar = jest.fn().mockResolvedValue('reemplazada');
    await expect(servicio({ reemplazar }).reemplazar(SESION, 3, REEMPLAZO)).resolves.toEqual({
      id: 3,
      planId: 2,
    });
    expect(reemplazar).toHaveBeenCalledWith(expect.any(String), 3, {
      ...REEMPLAZO,
      motivo: 'Cambio',
    });
  });

  it('traduce el cobro, su repetición y la reactivación', async function () {
    const registrarCobro = jest
      .fn()
      .mockResolvedValueOnce({ resultado: 'registrado', cobro: 5, reactivada: true })
      .mockResolvedValueOnce({ resultado: 'repetido', cobro: 5, reactivada: false });
    const suscripciones = servicio({ registrarCobro });
    await expect(suscripciones.registrarCobro(SESION, 3, COBRO)).resolves.toEqual({
      id: 5,
      repetido: false,
      empresaReactivada: true,
    });
    await expect(suscripciones.registrarCobro(SESION, 3, COBRO)).resolves.toEqual({
      id: 5,
      repetido: true,
      empresaReactivada: false,
    });
    expect(registrarCobro).toHaveBeenCalledWith(expect.any(String), 3, {
      ...COBRO,
      referencia: 'Recibo',
    });
  });

  it.each([
    ['clave_en_uso', ConflictException],
    ['sin_suscripcion', ConflictException],
    ['suscripcion_cambiada', ConflictException],
    ['periodo', ConflictException],
    ['monto', BadRequestException],
    ['fecha_invalida', BadRequestException],
    ['invalido', BadRequestException],
    ['inexistente', NotFoundException],
  ])('al cobrar, %s responde el error que corresponde', async function (resultado, error) {
    const registrarCobro = jest
      .fn()
      .mockResolvedValue({ resultado, cobro: null, reactivada: false });
    await expect(
      servicio({ registrarCobro }).registrarCobro(SESION, 3, COBRO),
    ).rejects.toBeInstanceOf(error);
  });

  it.each([
    ['invalido', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('al anular, %s responde el error que corresponde', async function (resultado, error) {
    const anularCobro = jest.fn().mockResolvedValue(resultado);
    await expect(
      servicio({ anularCobro }).anularCobro(SESION, 3, 5, { motivo: 'x' }),
    ).rejects.toBeInstanceOf(error);
  });

  it('sin permiso en la base, cobrar responde 403', async function () {
    const registrarCobro = jest.fn().mockResolvedValue(null);
    await expect(
      servicio({ registrarCobro }).registrarCobro(SESION, 3, COBRO),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un identificador fuera de rango no llega a la base', async function () {
    const nunca = jest.fn();
    const suscripciones = servicio({
      registrar: nunca,
      reemplazar: nunca,
      registrarCobro: nunca,
      anularCobro: nunca,
    });
    const grande = 2_147_483_648;
    for (const promesa of [
      suscripciones.registrar(SESION, grande, CONTRATO),
      suscripciones.reemplazar(SESION, grande, REEMPLAZO),
      suscripciones.registrarCobro(SESION, grande, COBRO),
      suscripciones.anularCobro(SESION, 3, grande, { motivo: 'x' }),
    ]) {
      await expect(promesa).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(nunca).not.toHaveBeenCalled();
  });

  it('el historial exige que la empresa exista y responde 503 si la base falla', async function () {
    const historial = jest.fn().mockRejectedValue(new Error('sin conexión'));
    const inexistente = jest.fn().mockRejectedValue(new NotFoundException());
    await expect(servicio({ historial }, inexistente).historial(9)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(historial).not.toHaveBeenCalled();
    await expect(servicio({ historial }).historial(9)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
