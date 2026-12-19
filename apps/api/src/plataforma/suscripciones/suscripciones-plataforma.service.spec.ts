import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import type { CorreoCobrosService } from '../correo-cobros/correo-cobros.service';
import type { EmpresasPlataformaService } from '../empresas/empresas-plataforma.service';
import type { SuscripcionesPlataformaRepository } from './suscripciones-plataforma.repository';
import { SuscripcionesPlataformaService } from './suscripciones-plataforma.service';

const SESION = { identificador: 'sesion', operadorId: 1 } as unknown as SesionPlataformaActual;
const CONTRATO = { planId: 2, contratadaEl: '2026-12-01', precioEsperado: 10 };
const REEMPLAZO = { ...CONTRATO, suscripcionId: 7, motivo: ' Cambio ' };
const TERMINACION = { suscripcionId: 7, motivo: ' Se retira ' };
const SALDO = {
  sentido: 'a_favor' as const,
  montoCop: 5,
  motivo: ' Días sin usar ',
  claveIdempotencia: '0b6f9c1e-2d3a-4b5c-8d7e-9f0a1b2c3d4f',
};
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
  exigirProbado: jest.Mock = jest.fn(),
) {
  return new SuscripcionesPlataformaService(
    repositorio as SuscripcionesPlataformaRepository,
    { obtener } as unknown as EmpresasPlataformaService,
    { exigirProbado } as unknown as CorreoCobrosService,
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
    const anularCobro = jest
      .fn()
      .mockResolvedValue(resultado === null ? null : { resultado, suspendida: false });
    await expect(
      servicio({ anularCobro }).anularCobro(SESION, 3, 5, { motivo: 'x' }),
    ).rejects.toBeInstanceOf(error);
  });

  it('anular informa si la empresa quedó suspendida y si ya estaba anulado', async function () {
    const anularCobro = jest
      .fn()
      .mockResolvedValueOnce({ resultado: 'anulado', suspendida: true })
      .mockResolvedValueOnce({ resultado: 'ya_anulado', suspendida: false });
    const suscripciones = servicio({ anularCobro });
    await expect(suscripciones.anularCobro(SESION, 3, 5, { motivo: ' Error ' })).resolves.toEqual({
      id: 5,
      anulado: true,
      empresaSuspendida: true,
    });
    await expect(suscripciones.anularCobro(SESION, 3, 5, { motivo: 'Error' })).resolves.toEqual({
      id: 5,
      anulado: false,
      empresaSuspendida: false,
    });
    expect(anularCobro).toHaveBeenNthCalledWith(1, expect.any(String), 3, 5, 'Error');
  });

  it('sin la prueba del correo no contrata, reemplaza ni cobra', async function () {
    const nunca = jest.fn();
    const sinPrueba = jest.fn().mockRejectedValue(new ConflictException());
    const suscripciones = servicio(
      { registrar: nunca, reemplazar: nunca, registrarCobro: nunca },
      jest.fn(),
      sinPrueba,
    );
    for (const promesa of [
      suscripciones.registrar(SESION, 3, CONTRATO),
      suscripciones.reemplazar(SESION, 3, REEMPLAZO),
      suscripciones.registrarCobro(SESION, 3, COBRO),
    ]) {
      await expect(promesa).rejects.toBeInstanceOf(ConflictException);
    }
    expect(nunca).not.toHaveBeenCalled();
  });

  it('termina con el motivo sin espacios sobrantes e indica cuándo cierra', async function () {
    const terminar = jest
      .fn()
      .mockResolvedValueOnce({ resultado: 'programada', cierraEl: '2027-01-01' })
      .mockResolvedValueOnce({ resultado: 'terminada', cierraEl: '2026-12-01' });
    const suscripciones = servicio({ terminar });
    await expect(suscripciones.terminar(SESION, 3, TERMINACION)).resolves.toEqual({
      id: 3,
      suscripcionId: 7,
      cierraEl: '2027-01-01',
      cerrada: false,
    });
    await expect(suscripciones.terminar(SESION, 3, TERMINACION)).resolves.toMatchObject({
      cerrada: true,
    });
    expect(terminar).toHaveBeenCalledWith(expect.any(String), 3, {
      ...TERMINACION,
      motivo: 'Se retira',
    });
  });

  it.each([
    ['sin_suscripcion', ConflictException],
    ['suscripcion_cambiada', ConflictException],
    ['en_terminacion', ConflictException],
    ['invalido', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('al terminar, %s responde el error que corresponde', async function (resultado, error) {
    const terminar = jest
      .fn()
      .mockResolvedValue(resultado === null ? null : { resultado, cierraEl: null });
    await expect(servicio({ terminar }).terminar(SESION, 3, TERMINACION)).rejects.toBeInstanceOf(
      error,
    );
  });

  it('anula una terminación pendiente', async function () {
    const anularTerminacion = jest.fn().mockResolvedValue('anulada');
    await expect(
      servicio({ anularTerminacion }).anularTerminacion(SESION, 3, TERMINACION),
    ).resolves.toEqual({ id: 3, suscripcionId: 7 });
    expect(anularTerminacion).toHaveBeenCalledWith(expect.any(String), 3, {
      ...TERMINACION,
      motivo: 'Se retira',
    });
  });

  it.each([
    ['sin_terminacion', ConflictException],
    ['sin_suscripcion', ConflictException],
    ['suscripcion_cambiada', ConflictException],
    ['invalido', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('al anular la terminación, %s responde su error', async function (resultado, error) {
    const anularTerminacion = jest.fn().mockResolvedValue(resultado);
    await expect(
      servicio({ anularTerminacion }).anularTerminacion(SESION, 3, TERMINACION),
    ).rejects.toBeInstanceOf(error);
  });

  it('liquida un saldo una sola vez', async function () {
    const liquidarSaldo = jest
      .fn()
      .mockResolvedValueOnce('liquidado')
      .mockResolvedValueOnce('ya_liquidado');
    const suscripciones = servicio({ liquidarSaldo });
    await expect(
      suscripciones.liquidarSaldo(SESION, 3, 4, { motivo: ' Devuelto ' }),
    ).resolves.toEqual({ id: 4, liquidado: true });
    await expect(
      suscripciones.liquidarSaldo(SESION, 3, 4, { motivo: 'Devuelto' }),
    ).resolves.toEqual({ id: 4, liquidado: false });
    expect(liquidarSaldo).toHaveBeenNthCalledWith(1, expect.any(String), 3, 4, 'Devuelto');
  });

  it.each([
    ['anulado', ConflictException],
    ['invalido', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('al liquidar, %s responde su error', async function (resultado, error) {
    const liquidarSaldo = jest.fn().mockResolvedValue(resultado);
    await expect(
      servicio({ liquidarSaldo }).liquidarSaldo(SESION, 3, 4, { motivo: 'x' }),
    ).rejects.toBeInstanceOf(error);
  });

  it('registra un saldo y reconoce su repetición', async function () {
    const registrarSaldo = jest
      .fn()
      .mockResolvedValueOnce({ resultado: 'registrado', saldo: 4 })
      .mockResolvedValueOnce({ resultado: 'repetido', saldo: 4 });
    const suscripciones = servicio({ registrarSaldo });
    await expect(suscripciones.registrarSaldo(SESION, 3, 7, SALDO)).resolves.toEqual({
      id: 4,
      repetido: false,
    });
    await expect(suscripciones.registrarSaldo(SESION, 3, 7, SALDO)).resolves.toEqual({
      id: 4,
      repetido: true,
    });
    expect(registrarSaldo).toHaveBeenCalledWith(expect.any(String), 3, 7, {
      ...SALDO,
      motivo: 'Días sin usar',
    });
  });

  it.each([
    ['clave_en_uso', ConflictException],
    ['abierta', ConflictException],
    ['invalido', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('al registrar un saldo, %s responde su error', async function (resultado, error) {
    const registrarSaldo = jest
      .fn()
      .mockResolvedValue(resultado === null ? null : { resultado, saldo: null });
    await expect(
      servicio({ registrarSaldo }).registrarSaldo(SESION, 3, 7, SALDO),
    ).rejects.toBeInstanceOf(error);
  });

  it('anula un saldo', async function () {
    const anularSaldo = jest.fn().mockResolvedValue('anulado');
    await expect(
      servicio({ anularSaldo }).anularSaldo(SESION, 3, 4, { motivo: 'Error' }),
    ).resolves.toEqual({ id: 4, anulado: true });
  });

  it('el periodo por cobrar exige una suscripción abierta', async function () {
    const periodo = {
      suscripcionId: 7,
      periodoDesde: '2026-12-01',
      periodoHasta: '2026-12-31',
      cicloNuevo: false,
    };
    const periodoPorCobrar = jest.fn().mockResolvedValueOnce(periodo).mockResolvedValueOnce(null);
    const suscripciones = servicio({ periodoPorCobrar });
    await expect(suscripciones.periodoPorCobrar(3, '2026-12-01')).resolves.toEqual(periodo);
    await expect(suscripciones.periodoPorCobrar(3, '2026-12-01')).rejects.toBeInstanceOf(
      ConflictException,
    );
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
      terminar: nunca,
      registrarSaldo: nunca,
      anularSaldo: nunca,
    });
    const grande = 2_147_483_648;
    for (const promesa of [
      suscripciones.registrar(SESION, grande, CONTRATO),
      suscripciones.reemplazar(SESION, grande, REEMPLAZO),
      suscripciones.registrarCobro(SESION, grande, COBRO),
      suscripciones.anularCobro(SESION, 3, grande, { motivo: 'x' }),
      suscripciones.terminar(SESION, grande, TERMINACION),
      suscripciones.registrarSaldo(SESION, 3, grande, SALDO),
      suscripciones.anularSaldo(SESION, 3, grande, { motivo: 'x' }),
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
