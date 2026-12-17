import type { AlertasService } from '../../comun/alertas/alertas.service';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import type { CodigosCuentaRepository } from '../codigos-cuenta/codigos-cuenta.repository';
import type { ReautenticacionCuentaService } from '../cuentas/reautenticacion-cuenta.service';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { SesionMfaActual } from '../mfa/gestion-mfa.service';
import type { CorreosRecuperacionRepository } from './correos-recuperacion.repository';
import { CorreosRecuperacionService } from './correos-recuperacion.service';
import {
  MENSAJE_RECUPERACION_NO_APLICA,
  MENSAJE_RECUPERACION_NO_REGISTRADO,
  MENSAJE_RECUPERACION_SESION_CENTRAL,
  MENSAJE_RECUPERACION_SIN_MFA,
} from './reglas-correos-recuperacion';

const SOLICITUD = { correo: 'respaldo@correo.test', contrasena: 'clave-actual-1' };

function direccionOcupada(code: string) {
  return new Prisma.PrismaClientKnownRequestError('dirección en uso', {
    code,
    clientVersion: '7.10.0',
    meta: {
      driverAdapterError: {
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: 'direcciones_correo_empresa_pkey' },
          table: 'direcciones_correo_empresa',
        },
      },
    },
  });
}

function actual(clase: ClaseUsuario, central = true): SesionMfaActual {
  return {
    usuario: { sub: 9, nombre: 'Ana', empresaId: 4, clase, rolAsignado: null, permisos: [] },
    sesionCuenta: central ? { empresaId: 4, usuarioId: 9 } : undefined,
    peticion: { ip: '203.0.113.8' },
  } as unknown as SesionMfaActual;
}

describe('CorreosRecuperacionService (D245)', function () {
  const repositorio = { enEmpresa: jest.fn(), admisible: jest.fn() };
  const reautenticacion = { verificar: jest.fn(), factores: jest.fn() };
  const limites = { exigir: jest.fn(), registrarFallo: jest.fn(), registrarExito: jest.fn() };
  const limitesEnlaces = { registrarEmision: jest.fn() };
  const envio = {
    disponible: jest.fn(),
    exigirSinPausa: jest.fn(),
    avisar: jest.fn(),
    enviarCodigoCorreoRecuperacion: jest.fn(),
    avisarDireccionNoDisponible: jest.fn(),
  };
  let servicio: CorreosRecuperacionService;

  beforeEach(function () {
    jest.resetAllMocks();
    envio.disponible.mockReturnValue(true);
    reautenticacion.verificar.mockResolvedValue({ conFactor: false });
    servicio = new CorreosRecuperacionService(
      repositorio as unknown as CorreosRecuperacionRepository,
      {} as CodigosCuentaRepository,
      reautenticacion as unknown as ReautenticacionCuentaService,
      limites as unknown as LimitesCuentasService,
      limitesEnlaces as unknown as LimitesEnlacesService,
      envio as unknown as EnvioEnlacesService,
      new TareasCuentasService({ emitirAgrupada: jest.fn() } as unknown as AlertasService),
    );
  });

  it.each(['cliente', 'desarrollador'] as ClaseUsuario[])(
    'la clase %s no puede consultar, pedir ni confirmar',
    async function (clase) {
      const error = new ForbiddenException(MENSAJE_RECUPERACION_NO_APLICA);
      await expect(servicio.estado(actual(clase))).rejects.toThrow(error);
      await expect(servicio.solicitar(actual(clase), SOLICITUD)).rejects.toThrow(error);
      await expect(servicio.confirmar(actual(clase), '123456')).rejects.toThrow(error);
      expect(repositorio.enEmpresa).not.toHaveBeenCalled();
    },
  );

  it('una sesión heredada no puede consultar, pedir ni confirmar, sin comprobar la contraseña', async function () {
    const error = new ForbiddenException(MENSAJE_RECUPERACION_SESION_CENTRAL);
    const heredada = actual('dueno', false);
    await expect(servicio.estado(heredada)).rejects.toThrow(error);
    await expect(servicio.solicitar(heredada, SOLICITUD)).rejects.toThrow(error);
    await expect(servicio.confirmar(heredada, '123456')).rejects.toThrow(error);
    expect(reautenticacion.verificar).not.toHaveBeenCalled();
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it('una cuenta administrativa sin factor comprobado no cambia nada', async function () {
    await expect(servicio.solicitar(actual('dueno'), SOLICITUD)).rejects.toThrow(
      new ForbiddenException(MENSAJE_RECUPERACION_SIN_MFA),
    );
    expect(limitesEnlaces.registrarEmision).not.toHaveBeenCalled();
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
    expect(envio.enviarCodigoCorreoRecuperacion).not.toHaveBeenCalled();
  });

  it('un código de recuperación no vale como factor y se rechaza antes de comprobarlo', async function () {
    await expect(
      servicio.solicitar(actual('dueno'), {
        ...SOLICITUD,
        reautenticacion: { tipo: 'recuperacion', codigo: 'AAAA-BBBB-CCCC-DDDD' },
      }),
    ).rejects.toThrow(new BadRequestException(MENSAJE_RECUPERACION_SIN_MFA));
    expect(reautenticacion.verificar).not.toHaveBeenCalled();
  });

  it('con el correo en pausa no comprueba credenciales ni toca la base', async function () {
    envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
    await expect(servicio.solicitar(actual('empleado'), SOLICITUD)).rejects.toThrow('en pausa');
    await expect(servicio.confirmar(actual('empleado'), '123456')).rejects.toThrow('en pausa');
    expect(reautenticacion.verificar).not.toHaveBeenCalled();
    expect(limites.exigir).not.toHaveBeenCalled();
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it('una dirección de otra cuenta responde igual que una libre, con un aviso en vez del código (D246)', async function () {
    repositorio.enEmpresa.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const libre = await servicio.solicitar(actual('empleado'), SOLICITUD);
    expect(envio.enviarCodigoCorreoRecuperacion).toHaveBeenCalledTimes(1);
    expect(envio.avisarDireccionNoDisponible).not.toHaveBeenCalled();
    await expect(servicio.solicitar(actual('empleado'), SOLICITUD)).resolves.toEqual(libre);
    expect(envio.enviarCodigoCorreoRecuperacion).toHaveBeenCalledTimes(1);
    expect(envio.avisarDireccionNoDisponible).toHaveBeenCalledWith(
      SOLICITUD.correo,
      expect.any(Date),
    );
  });

  it('si otra cuenta la registra antes de confirmar responde un 409 genérico y no avisa (D246)', async function () {
    repositorio.enEmpresa.mockRejectedValue(direccionOcupada('P2010'));
    await expect(servicio.confirmar(actual('empleado'), '123456')).rejects.toThrow(
      new ConflictException(MENSAJE_RECUPERACION_NO_REGISTRADO),
    );
    expect(limites.registrarExito).not.toHaveBeenCalled();
    expect(envio.avisar).not.toHaveBeenCalled();
  });

  it('para recuperar indica si la cuenta exige además un código guardado (D243)', async function () {
    const cuenta = { empresaId: 4, usuarioId: 9 };
    const fecha = new Date();
    repositorio.admisible.mockResolvedValueOnce(null);
    await expect(servicio.correoParaRecuperar(cuenta, 3, fecha)).resolves.toBeNull();
    for (const [clase, permisos, exigeCodigoGuardado] of [
      ['dueno', [], true],
      ['empleado', ['empleados.gestionar'], true],
      ['empleado', [], false],
    ]) {
      repositorio.admisible.mockResolvedValueOnce({
        correo: 'respaldo@correo.test',
        clase,
        permisos,
      });
      await expect(servicio.correoParaRecuperar(cuenta, 3, fecha)).resolves.toEqual({
        correo: 'respaldo@correo.test',
        exigeCodigoGuardado,
      });
    }
  });
});
