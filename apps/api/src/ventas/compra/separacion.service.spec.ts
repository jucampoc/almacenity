import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import type { CodigosCuentaRepository } from '../../seguridad/codigos-cuenta/codigos-cuenta.repository';
import { hashearContrasenaCuenta } from '../../seguridad/contrasenas/contrasena-cuenta';
import type { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import type { LimitesCuentasService } from '../../seguridad/limites-cuentas/limites-cuentas.service';
import { hashCodigoRegistro } from '../../seguridad/registro-clientes/reglas-registro-clientes';
import {
  MENSAJE_SEPARACION_EN_REVISION,
  MENSAJE_SEPARACION_SIN_CORREO,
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

describe('SeparacionService (D177)', function () {
  const repositorio = {
    enEmpresa: jest.fn(),
    contrasenaHash: jest.fn(),
    bloquearCuenta: jest.fn(),
    perfilDeCuenta: jest.fn(),
    solicitudVigente: jest.fn(),
    registrar: jest.fn(),
    confirmar: jest.fn(),
  };
  const codigos = {
    emitir: jest.fn(),
    bloquearPendiente: jest.fn(),
    registrarIntentoFallido: jest.fn(),
    usar: jest.fn(),
  };
  const limites = { exigir: jest.fn(), registrarFallo: jest.fn(), registrarExito: jest.fn() };
  const envio = { disponible: jest.fn(), enviarCodigoSeparacion: jest.fn() };
  const servicio = new SeparacionService(
    repositorio as unknown as SeparacionRepository,
    codigos as unknown as CodigosCuentaRepository,
    limites as unknown as LimitesCuentasService,
    envio as unknown as EnvioEnlacesService,
  );
  let hash: string;

  function solicitar(contrasena = CONTRASENA) {
    return servicio.solicitar(usuario(), { contrasena, confirmo: true }, 'ip');
  }

  beforeAll(async function () {
    hash = await hashearContrasenaCuenta(CONTRASENA);
  });

  beforeEach(function () {
    for (const grupo of [repositorio, codigos, limites, envio]) {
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
    repositorio.contrasenaHash.mockResolvedValue(hash);
    repositorio.bloquearCuenta.mockResolvedValue({
      correo: 'Ana@Acceso.test',
      correoVerificadoEn: VERIFICADO,
      clienteId: 8,
    });
    repositorio.solicitudVigente.mockResolvedValue(null);
    envio.disponible.mockReturnValue(true);
  });

  it('con otra contraseña no registra la solicitud ni envía el código', async function () {
    await expect(solicitar('otra')).rejects.toThrow(BadRequestException);
    expect(repositorio.registrar).not.toHaveBeenCalled();
    expect(codigos.emitir).not.toHaveBeenCalled();
    expect(limites.registrarFallo).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: 'reautenticacion' }),
    );
  });

  it('reautenticada, registra la solicitud y envía el código solo al correo de acceso', async function () {
    await solicitar();
    expect(repositorio.registrar).toHaveBeenCalledWith(TX, 4, 9, 8);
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
      await expect(
        servicio.solicitar(usuario(clase), { contrasena: CONTRASENA, confirmo: true }, 'ip'),
      ).rejects.toThrow(ForbiddenException);
      await expect(servicio.confirmar(usuario(clase), { codigo: CODIGO }, 'ip')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(servicio.estado(usuario(clase))).rejects.toThrow(ForbiddenException);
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
});
