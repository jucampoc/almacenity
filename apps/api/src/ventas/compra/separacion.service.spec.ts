import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import type { CapacidadCorreoService } from '../../seguridad/capacidad-correo/capacidad-correo.service';
import type { CodigosCuentaRepository } from '../../seguridad/codigos-cuenta/codigos-cuenta.repository';
import type { ReautenticacionCuentaService } from '../../seguridad/cuentas/reautenticacion-cuenta.service';
import type { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import type { LimitesCuentasService } from '../../seguridad/limites-cuentas/limites-cuentas.service';
import type { SesionMfaActual } from '../../seguridad/mfa/gestion-mfa.service';
import { hashCodigoRegistro } from '../../seguridad/registro-clientes/reglas-registro-clientes';
import {
  MENSAJE_SEPARACION_EN_REVISION,
  MENSAJE_SEPARACION_SIN_CORREO,
  MENSAJE_SEPARACION_SIN_PENDIENTE,
  MENSAJE_SEPARACION_SIN_PERFIL,
} from './reglas-compra';
import type { SeparacionRepository } from './separacion.repository';
import { SeparacionService } from './separacion.service';

const TX = { tx: true };
const CONTRASENA = 'clave-de-prueba-1';
const CODIGO = '123456';
const VERIFICADO = new Date('2026-12-01T00:00:00Z');
const SOLICITADA = new Date('2026-12-10T00:00:00Z');

function usuario(clase: UsuarioAutenticado['clase'] = 'cliente'): UsuarioAutenticado {
  return { sub: 9, nombre: 'Ana', empresaId: 4, clase, rolAsignado: null, permisos: [] };
}

function actual(clase?: UsuarioAutenticado['clase']): SesionMfaActual {
  return {
    usuario: usuario(clase),
    sesionCuenta: undefined,
    peticion: { ip: 'ip' } as SesionMfaActual['peticion'],
  };
}

describe('SeparacionService (D177, D179 y D182)', function () {
  const repositorio = {
    enEmpresa: jest.fn(),
    bloquearCuenta: jest.fn(),
    perfilDeCuenta: jest.fn(),
    solicitudVigente: jest.fn(),
    registrar: jest.fn(),
    confirmar: jest.fn(),
    retirar: jest.fn(),
  };
  const codigos = {
    invalidarPendientes: jest.fn(),
    emitir: jest.fn(),
    bloquearPendiente: jest.fn(),
    registrarIntentoFallido: jest.fn(),
    usar: jest.fn(),
  };
  const limites = { exigir: jest.fn(), registrarFallo: jest.fn(), registrarExito: jest.fn() };
  const envio = {
    disponible: jest.fn(),
    enviarCodigoSeparacion: jest.fn(),
    exigirSinPausa: jest.fn(),
  };
  const reautenticacion = { factores: jest.fn(), verificar: jest.fn() };
  const capacidad = { reservarGlobal: jest.fn() };
  const servicio = new SeparacionService(
    repositorio as unknown as SeparacionRepository,
    codigos as unknown as CodigosCuentaRepository,
    limites as unknown as LimitesCuentasService,
    envio as unknown as EnvioEnlacesService,
    reautenticacion as unknown as ReautenticacionCuentaService,
    capacidad as unknown as CapacidadCorreoService,
  );

  function solicitar() {
    return servicio.solicitar(actual(), { contrasena: CONTRASENA });
  }

  beforeEach(function () {
    for (const grupo of [repositorio, codigos, limites, envio, reautenticacion, capacidad]) {
      for (const simulado of Object.values(grupo)) {
        simulado.mockReset();
      }
    }
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    reautenticacion.verificar.mockResolvedValue({ conFactor: false });
    reautenticacion.factores.mockResolvedValue(null);
    repositorio.bloquearCuenta.mockResolvedValue({
      correo: 'Ana@Acceso.test',
      correoVerificadoEn: VERIFICADO,
      clienteId: 8,
    });
    repositorio.solicitudVigente.mockResolvedValue(null);
    envio.disponible.mockReturnValue(true);
  });

  it('con un código de recuperación, la solicitud y su retiro van en la transacción que lo gasta', async function () {
    const factor = {
      codigoReemplazo: 'NUEVO',
      enTransaccion: jest.fn(function (operacion: (tx: unknown) => Promise<unknown>) {
        return operacion(TX);
      }),
    };
    reautenticacion.verificar.mockResolvedValue({ conFactor: true, factor });
    await expect(solicitar()).resolves.toMatchObject({ codigoReemplazo: 'NUEVO' });
    repositorio.solicitudVigente.mockResolvedValue({ id: 3, solicitadaEn: new Date() });
    await expect(servicio.retirar(actual(), { contrasena: CONTRASENA })).resolves.toMatchObject({
      codigoReemplazo: 'NUEVO',
    });
    expect(factor.enTransaccion).toHaveBeenCalledTimes(2);
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it('sin reautenticarse no registra la solicitud ni envía el código', async function () {
    reautenticacion.verificar.mockRejectedValue(new BadRequestException());
    await expect(solicitar()).rejects.toThrow(BadRequestException);
    expect(repositorio.registrar).not.toHaveBeenCalled();
    expect(codigos.emitir).not.toHaveBeenCalled();
    expect(envio.enviarCodigoSeparacion).not.toHaveBeenCalled();
  });

  it('con el correo en pausa no registra la solicitud, no emite el código ni gasta límites (D205)', async function () {
    envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
    await expect(solicitar()).rejects.toThrow('en pausa');
    expect(limites.registrarFallo).not.toHaveBeenCalled();
    expect(repositorio.registrar).not.toHaveBeenCalled();
    expect(codigos.emitir).not.toHaveBeenCalled();
  });

  it('reautenticada, registra la solicitud y envía el código solo al correo de acceso', async function () {
    await solicitar();
    expect(repositorio.registrar).toHaveBeenCalledWith(TX, 4, 9, 8, false);
    const [destinatario, codigo] = envio.enviarCodigoSeparacion.mock.calls[0] as [string, string];
    expect(destinatario).toBe('ana@acceso.test');
    expect(codigos.emitir).toHaveBeenCalledWith(
      TX,
      4,
      9,
      'separacion_perfil',
      hashCodigoRegistro(4, 9, codigo),
      600_000,
    );
    expect(repositorio.confirmar).not.toHaveBeenCalled();
  });

  it.each([
    ['sin perfil', { clienteId: null }, null, MENSAJE_SEPARACION_SIN_PERFIL],
    ['sin correo verificado', { correoVerificadoEn: null }, null, MENSAJE_SEPARACION_SIN_CORREO],
    [
      'ya confirmada',
      {},
      { id: 1, solicitadaEn: SOLICITADA, confirmadaEn: SOLICITADA },
      MENSAJE_SEPARACION_EN_REVISION,
    ],
  ])('%s responde 409 sin registrar nada', async function (_caso, cambios, vigente, mensaje) {
    repositorio.bloquearCuenta.mockResolvedValue({
      correo: 'ana@acceso.test',
      correoVerificadoEn: VERIFICADO,
      clienteId: 8,
      ...cambios,
    });
    repositorio.solicitudVigente.mockResolvedValue(vigente);
    await expect(solicitar()).rejects.toThrow(new ConflictException(mensaje));
    expect(repositorio.registrar).not.toHaveBeenCalled();
    expect(envio.enviarCodigoSeparacion).not.toHaveBeenCalled();
  });

  it('solo las cuentas de clientes la piden', async function () {
    for (const clase of ['empleado', 'dueno', 'desarrollador'] as const) {
      await expect(servicio.solicitar(actual(clase), { contrasena: CONTRASENA })).rejects.toThrow(
        ForbiddenException,
      );
      await expect(servicio.retirar(actual(clase), { contrasena: CONTRASENA })).rejects.toThrow(
        ForbiddenException,
      );
      await expect(servicio.confirmar(usuario(clase), { codigo: CODIGO }, 'ip')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(servicio.estado(actual(clase))).rejects.toThrow(ForbiddenException);
    }
  });

  it.each([
    ['el código correcto', {}, VERIFICADO, CODIGO, true],
    ['otro código', {}, VERIFICADO, '000000', false],
    ['un código vencido', { vigente: false }, VERIFICADO, CODIGO, false],
    ['el correo de acceso cambiado', {}, new Date('2026-12-11T00:00:00Z'), CODIGO, false],
  ])('con %s confirma: %#', async function (_caso, cambios, correoVerificadoEn, codigo, valida) {
    repositorio.bloquearCuenta.mockResolvedValue({
      correo: 'ana@acceso.test',
      correoVerificadoEn,
      clienteId: 8,
    });
    repositorio.solicitudVigente.mockResolvedValue({
      id: 1,
      solicitadaEn: SOLICITADA,
      confirmadaEn: null,
    });
    codigos.bloquearPendiente.mockResolvedValue({
      id: 70,
      codigoHash: hashCodigoRegistro(4, 9, CODIGO),
      intentos: 0,
      vigente: true,
      ...cambios,
    });
    const respuesta = servicio.confirmar(usuario(), { codigo }, 'ip');
    if (valida) {
      await respuesta;
      expect(codigos.usar).toHaveBeenCalledWith(TX, 70);
      expect(repositorio.confirmar).toHaveBeenCalledWith(TX, 1);
    } else {
      await expect(respuesta).rejects.toThrow(BadRequestException);
      expect(repositorio.confirmar).not.toHaveBeenCalled();
    }
  });

  it('registra si la cuenta presentó un factor', async function () {
    reautenticacion.verificar.mockResolvedValue({ conFactor: true });
    await solicitar();
    expect(repositorio.registrar).toHaveBeenCalledWith(TX, 4, 9, 8, true);
  });

  it.each([
    ['sin confirmar', null],
    ['confirmada', SOLICITADA],
  ])(
    'retira una solicitud %s e invalida el código pendiente',
    async function (_caso, confirmadaEn) {
      repositorio.solicitudVigente.mockResolvedValue({
        id: 1,
        solicitadaEn: SOLICITADA,
        confirmadaEn,
      });
      await servicio.retirar(actual(), { contrasena: CONTRASENA });
      expect(reautenticacion.verificar).toHaveBeenCalledWith(actual(), { contrasena: CONTRASENA });
      expect(repositorio.retirar).toHaveBeenCalledWith(TX, 1, 9);
      expect(codigos.invalidarPendientes).toHaveBeenCalledWith(TX, 4, 9, 'separacion_perfil');
    },
  );

  it('sin reautenticarse no retira nada', async function () {
    reautenticacion.verificar.mockRejectedValue(new BadRequestException());
    await expect(servicio.retirar(actual(), { contrasena: 'otra' })).rejects.toThrow(
      BadRequestException,
    );
    expect(repositorio.retirar).not.toHaveBeenCalled();
  });

  it.each([
    ['sin solicitud pendiente', 8],
    ['con el perfil ya separado', null],
  ])('%s el retiro responde 409', async function (_caso, clienteId) {
    repositorio.bloquearCuenta.mockResolvedValue({
      correo: 'ana@acceso.test',
      correoVerificadoEn: VERIFICADO,
      clienteId,
    });
    await expect(servicio.retirar(actual(), { contrasena: CONTRASENA })).rejects.toThrow(
      new ConflictException(MENSAJE_SEPARACION_SIN_PENDIENTE),
    );
    expect(repositorio.retirar).not.toHaveBeenCalled();
  });
});
