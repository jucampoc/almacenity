import type { AlertasService } from '../../comun/alertas/alertas.service';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from '../../plataforma/verificacion-correo/token-verificacion';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { EnlaceNoEmitido, type EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO } from '../enlaces/mensajes-enlaces';
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { GestionMfaService, SesionMfaActual } from '../mfa/gestion-mfa.service';
import type { Transaccion } from '../seguridad.repository';
import { CambioCorreoService } from './cambio-correo.service';
import type { CentralCuentasService, ContextoCentral } from './central-cuentas.service';
import type { CuentasRepository } from './cuentas.repository';
import {
  MENSAJE_CAMBIO_CORREO_SOLICITADO,
  MENSAJE_CORREO_CAMBIADO,
  MENSAJE_REAUTENTICACION_CORREO,
} from './mensajes-cuentas';
import { TareasCuentasService } from './tareas-cuentas';

const direcciones = jest.fn();
const TX = { $queryRaw: direcciones } as unknown as Transaccion;
const VENCE = new Date('2027-01-01T00:00:00Z');
const CONTEXTO: ContextoCentral = {
  hostname: 'app.ejemplo.test',
  origen: 'https://app.ejemplo.test',
  ip: '203.0.113.8',
  agente: 'Navegador',
  cookies: undefined,
};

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

function actual(clase: ClaseUsuario, permisos: string[] = []): SesionMfaActual {
  return {
    usuario: {
      sub: 9,
      nombre: 'Ana',
      empresaId: 4,
      clase,
      rolAsignado: null,
      permisos: permisos as UsuarioAutenticado['permisos'],
    },
    sesionCuenta: undefined,
    peticion: { ip: '203.0.113.8' } as SesionMfaActual['peticion'],
  };
}

describe('CambioCorreoService (D117, D123, D130)', function () {
  const token = generarTokenVerificacion();
  const central = {
    disponible: jest.fn(),
    exigir: jest.fn(),
    empresa: jest.fn(),
    baseEnlace: jest.fn(),
  };
  const repositorio = {
    hashDeCuenta: jest.fn(),
    enEmpresa: jest.fn(),
    codigoDeEmpresa: jest.fn(),
    correoDeCuenta: jest.fn(),
    correoDeEnlace: jest.fn(),
  };
  const enlaces = { emitir: jest.fn(), consumir: jest.fn() };
  const envio = { enviar: jest.fn(), avisar: jest.fn(), exigirSinPausa: jest.fn() };
  const limitesEnlaces = {
    registrarEmision: jest.fn(),
    exigirConsumo: jest.fn(),
    registrarFalloConsumo: jest.fn(),
  };
  const limitesCuentas = {
    exigir: jest.fn(),
    registrarFallo: jest.fn(),
    registrarExito: jest.fn(),
  };
  const gestionMfa = { verificarReautenticacion: jest.fn() };
  let hash: string;
  let tareas: TareasCuentasService;
  let servicio: CambioCorreoService;

  beforeAll(async function () {
    hash = await hashearContrasenaCuenta('clave-actual-1');
  });

  beforeEach(function () {
    jest.resetAllMocks();
    direcciones.mockResolvedValue([]);
    central.disponible.mockReturnValue(true);
    central.exigir.mockReturnValue(true);
    central.empresa.mockResolvedValue({ id: 4, codigoEmpresa: 'bodega' });
    central.baseEnlace.mockReturnValue('https://app.ejemplo.test/confirmar-correo?empresa=bodega');
    repositorio.hashDeCuenta.mockResolvedValue(hash);
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.codigoDeEmpresa.mockResolvedValue('bodega');
    repositorio.correoDeCuenta.mockResolvedValue('Ana@Bodega.test');
    repositorio.correoDeEnlace.mockResolvedValue('ana@bodega.test');
    enlaces.emitir.mockResolvedValue({
      token: 'secreto',
      correo: 'nueva@bodega.test',
      venceEn: VENCE,
    });
    enlaces.consumir.mockResolvedValue({
      usuarioId: 9,
      proposito: 'cambio_correo',
      correo: 'nueva@bodega.test',
    });
    tareas = new TareasCuentasService({ emitirAgrupada: jest.fn() } as unknown as AlertasService);
    servicio = new CambioCorreoService(
      central as unknown as CentralCuentasService,
      repositorio as unknown as CuentasRepository,
      enlaces as unknown as EnlacesCuentaService,
      envio as unknown as EnvioEnlacesService,
      limitesEnlaces as unknown as LimitesEnlacesService,
      limitesCuentas as unknown as LimitesCuentasService,
      gestionMfa as unknown as GestionMfaService,
      tareas,
    );
  });

  describe('solicitar', function () {
    it('sin entrada central responde 503 antes de verificar nada', async function () {
      central.disponible.mockReturnValue(false);
      await expect(
        servicio.solicitar(actual('empleado'), {
          correoNuevo: 'nueva@bodega.test',
          contrasena: 'clave-actual-1',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(repositorio.hashDeCuenta).not.toHaveBeenCalled();
    });

    it('con el correo en pausa no pide ni confirma el cambio, y el enlace no se consume (D205)', async function () {
      envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
      await expect(
        servicio.solicitar(actual('empleado'), {
          correoNuevo: 'nueva@bodega.test',
          contrasena: 'clave-actual-1',
        }),
      ).rejects.toThrow('en pausa');
      await expect(
        servicio.confirmar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).rejects.toThrow('en pausa');
      expect(repositorio.hashDeCuenta).not.toHaveBeenCalled();
      expect(limitesEnlaces.registrarEmision).not.toHaveBeenCalled();
      expect(enlaces.emitir).not.toHaveBeenCalled();
      expect(enlaces.consumir).not.toHaveBeenCalled();
    });

    it('una contraseña incorrecta responde 400 y cuenta el fallo de reautenticación', async function () {
      await expect(
        servicio.solicitar(actual('empleado'), {
          correoNuevo: 'nueva@bodega.test',
          contrasena: 'otra-clave',
        }),
      ).rejects.toThrow(new BadRequestException(MENSAJE_REAUTENTICACION_CORREO));
      expect(limitesCuentas.registrarFallo).toHaveBeenCalledWith({
        operacion: 'reautenticacion',
        ip: '203.0.113.8',
        empresa: 'empresa-4',
        correo: 'cuenta-9',
      });
      expect(enlaces.emitir).not.toHaveBeenCalled();
    });

    it('una cuenta con MFA exige también el segundo factor', async function () {
      await expect(
        servicio.solicitar(actual('dueno'), {
          correoNuevo: 'nueva@bodega.test',
          contrasena: 'clave-actual-1',
        }),
      ).rejects.toThrow(new BadRequestException(MENSAJE_REAUTENTICACION_CORREO));
      expect(gestionMfa.verificarReautenticacion).not.toHaveBeenCalled();

      const reautenticacion = { tipo: 'totp' as const, codigo: '123456' };
      await servicio.solicitar(actual('dueno'), {
        correoNuevo: 'nueva@bodega.test',
        contrasena: 'clave-actual-1',
        reautenticacion,
      });
      const [sesion, enviada] = gestionMfa.verificarReautenticacion.mock.calls[0] as [
        SesionMfaActual,
        unknown,
      ];
      expect(sesion.usuario.sub).toBe(9);
      expect(enviada).toBe(reautenticacion);
    });

    it('un código de recuperación se gasta solo si la solicitud sigue, y devuelve su reemplazo', async function () {
      const factor = { codigoReemplazo: 'NUEVO', enTransaccion: jest.fn() };
      gestionMfa.verificarReautenticacion.mockResolvedValue(factor);
      const solicitud = {
        correoNuevo: 'nueva@bodega.test',
        contrasena: 'clave-actual-1',
        reautenticacion: { tipo: 'recuperacion' as const, codigo: 'AAAA-BBBB-CCCC-DDDD' },
      };
      limitesEnlaces.registrarEmision.mockRejectedValueOnce(new Error('límite'));
      await expect(servicio.solicitar(actual('dueno'), solicitud)).rejects.toThrow('límite');
      expect(factor.enTransaccion).not.toHaveBeenCalled();

      factor.enTransaccion.mockRejectedValueOnce(new Error('ya usado'));
      await expect(servicio.solicitar(actual('dueno'), solicitud)).rejects.toThrow('ya usado');
      await tareas.esperar();
      expect(enlaces.emitir).not.toHaveBeenCalled();

      await expect(servicio.solicitar(actual('dueno'), solicitud)).resolves.toEqual({
        mensaje: MENSAJE_CAMBIO_CORREO_SOLICITADO,
        codigoReemplazo: 'NUEVO',
      });
    });

    it('envía el enlace al correo nuevo y el aviso al anterior sin cambiar el vigente', async function () {
      await expect(
        servicio.solicitar(actual('empleado'), {
          correoNuevo: ' Nueva@Bodega.TEST ',
          contrasena: 'clave-actual-1',
        }),
      ).resolves.toEqual({ mensaje: MENSAJE_CAMBIO_CORREO_SOLICITADO });
      await tareas.esperar();

      expect(enlaces.emitir).toHaveBeenCalledWith(
        {
          empresaId: 4,
          usuarioId: 9,
          proposito: 'cambio_correo',
          correoNuevo: 'nueva@bodega.test',
        },
        TX,
      );
      expect(envio.enviar).toHaveBeenCalledWith({
        proposito: 'cambio_correo',
        destinatario: 'nueva@bodega.test',
        base: 'https://app.ejemplo.test/confirmar-correo?empresa=bodega',
        token: 'secreto',
        venceEn: VENCE,
      });
      expect(envio.avisar).toHaveBeenCalledWith('cambio_correo_solicitado', 'ana@bodega.test');
    });

    it('un correo nuevo en uso o igual responde lo mismo y no envía nada', async function () {
      enlaces.emitir.mockRejectedValue(new EnlaceNoEmitido('correo_en_uso'));
      await expect(
        servicio.solicitar(actual('empleado'), {
          correoNuevo: 'ocupado@bodega.test',
          contrasena: 'clave-actual-1',
        }),
      ).resolves.toEqual({ mensaje: MENSAJE_CAMBIO_CORREO_SOLICITADO });
      await tareas.esperar();
      expect(envio.enviar).not.toHaveBeenCalled();
      expect(envio.avisar).not.toHaveBeenCalled();
    });
  });

  describe('confirmar', function () {
    it('consume el enlace y avisa al correo anterior', async function () {
      await expect(
        servicio.confirmar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).resolves.toEqual({ mensaje: MENSAJE_CORREO_CAMBIADO });
      await tareas.esperar();
      expect(repositorio.correoDeEnlace).toHaveBeenCalledWith(TX, 4, calcularHashToken(token));
      expect(enlaces.consumir).toHaveBeenCalledWith(
        { empresaId: 4, proposito: 'cambio_correo', token },
        TX,
      );
      expect(envio.avisar).toHaveBeenCalledWith('correo_cambiado', 'ana@bodega.test');
    });

    it('avisa también a los correos de recuperación, sin repetir y sin escribir al correo nuevo', async function () {
      direcciones.mockResolvedValue([
        { correo: 'nueva@bodega.test' },
        { correo: 'ana@bodega.test' },
        { correo: 'respaldo@ana.test' },
      ]);
      await servicio.confirmar({ codigoEmpresa: 'bodega', token }, CONTEXTO);
      await tareas.esperar();
      expect(envio.avisar.mock.calls).toEqual([
        ['correo_cambiado', 'ana@bodega.test'],
        ['correo_cambiado', 'respaldo@ana.test'],
      ]);
    });

    it('si el enlace falla o venció conserva el correo y responde 400', async function () {
      enlaces.consumir.mockResolvedValue(null);
      await expect(
        servicio.confirmar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).rejects.toThrow(new BadRequestException(MENSAJE_ENLACE_NO_VALIDO));
      await tareas.esperar();
      expect(envio.avisar).not.toHaveBeenCalled();
      expect(limitesEnlaces.registrarFalloConsumo).toHaveBeenCalled();
    });

    it('si otra cuenta ocupa la dirección en ese momento responde como un enlace no válido (D246)', async function () {
      enlaces.consumir.mockRejectedValue(direccionOcupada('P2010'));
      await expect(
        servicio.confirmar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).rejects.toThrow(new BadRequestException(MENSAJE_ENLACE_NO_VALIDO));
      await tareas.esperar();
      expect(envio.avisar).not.toHaveBeenCalled();
    });
  });
});
