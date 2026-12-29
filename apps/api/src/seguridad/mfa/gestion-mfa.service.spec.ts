import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { AccesoCuentaService } from './acceso-cuenta.service';
import type { ContextoMfaService } from './contexto-mfa.service';
import type { FactoresMfaService } from './factores-mfa.service';
import { GestionMfaService, type SesionMfaActual } from './gestion-mfa.service';
import type { MfaCuentaRepository } from './mfa-cuenta.repository';

const DUENO: UsuarioAutenticado = {
  sub: 9,
  nombre: 'Ana',
  empresaId: 3,
  clase: 'dueno',
  rolAsignado: null,
  permisos: [],
};

const TX = { tx: true };
const RECONOCIDO = { id: 5, reemplazo: 'NUEVO', hashReemplazo: 'hash' };
const CODIGO = { tipo: 'recuperacion' as const, codigo: 'AAAA-BBBB-CCCC-DDDD' };

function preparar() {
  const repositorio = {
    eliminarTotp: jest.fn().mockResolvedValue({ version: 8 }),
    eliminarPasskey: jest.fn().mockResolvedValue({ version: 8 }),
    datosCuenta: jest.fn().mockResolvedValue({ nombre: 'Ana', correo: 'a@b.test', telefono: '3' }),
    totp: jest.fn(),
    regenerarCodigos: jest.fn().mockResolvedValue({ version: 8, correos: ['a@b.test'] }),
    enTransaccion: jest.fn(function (
      _empresa: number,
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    }),
  };
  const factores = {
    verificarTotp: jest.fn().mockResolvedValue({ version: 7 }),
    reconocerCodigo: jest.fn().mockResolvedValue(RECONOCIDO),
    canjearCodigo: jest.fn(async function (
      _cuenta: unknown,
      _codigo: unknown,
      operacion: (tx: unknown) => Promise<unknown>,
    ): Promise<{ resultado: unknown } | null> {
      return { resultado: await operacion(TX) };
    }),
    avisar: jest.fn(),
    exigirClave: jest.fn(),
    nuevoTotp: jest.fn().mockResolvedValue({ secreto: 'S', uri: 'otpauth://x' }),
    verificarPasskey: jest.fn(),
    estado: jest.fn(),
  };
  const accesos = {
    emitir: jest.fn().mockResolvedValue({ acceso: { metodo: 'central' }, cookie: 'cookie' }),
  };
  const limites = {
    exigir: jest.fn().mockResolvedValue(undefined),
    registrarFallo: jest.fn(),
    registrarExito: jest.fn(),
  };
  const contexto = {
    webauthnCentral: jest.fn().mockReturnValue(null),
  };
  const servicio = new GestionMfaService(
    repositorio as unknown as MfaCuentaRepository,
    factores as unknown as FactoresMfaService,
    accesos as unknown as AccesoCuentaService,
    limites as unknown as LimitesCuentasService,
    contexto as unknown as ContextoMfaService,
  );
  return { servicio, repositorio, factores, accesos, limites };
}

function actual(usuario: UsuarioAutenticado = DUENO, central = true): SesionMfaActual {
  return {
    usuario,
    sesionCuenta: central
      ? {
          id: 4,
          empresaId: 3,
          usuarioId: 9,
          codigoEmpresa: 'bodega',
          seguro: true,
          venceEn: new Date(),
        }
      : undefined,
    peticion: {
      hostname: 'bodega.almacenity.test',
      metodoHttp: 'POST',
      origen: undefined,
      ip: '203.0.113.5',
      agente: 'Navegador',
      cookies: '__Host-almacenity_sesion_bodega=x',
      token: undefined,
    },
  };
}

const TOTP = { tipo: 'totp' as const, codigo: '123456' };

describe('GestionMfaService', function () {
  it('una cuenta sin ámbito administrativo no administra factores', async function () {
    const { servicio } = preparar();
    await expect(
      servicio.estado(actual({ ...DUENO, clase: 'empleado', permisos: ['pedidos.ver_todos'] })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sin sesión central responde 401', async function () {
    const { servicio, limites } = preparar();
    await expect(servicio.eliminarTotp(actual(DUENO, false), TOTP)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(limites.exigir).not.toHaveBeenCalled();
  });

  it('exige reautenticación con un factor vigente antes de cambiar factores', async function () {
    const { servicio, factores, repositorio, limites, accesos } = preparar();
    factores.verificarTotp.mockResolvedValue(null);

    await expect(servicio.eliminarTotp(actual(), TOTP)).rejects.toBeInstanceOf(BadRequestException);
    expect(repositorio.eliminarTotp).not.toHaveBeenCalled();
    expect(limites.registrarFallo).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: 'reautenticacion' }),
    );
    expect(accesos.emitir).not.toHaveBeenCalled();
  });

  it('no deja quitar el último factor', async function () {
    const { servicio, repositorio } = preparar();
    repositorio.eliminarTotp.mockResolvedValue('ultimo');
    await expect(servicio.eliminarTotp(actual(), TOTP)).rejects.toBeInstanceOf(ConflictException);
    repositorio.eliminarPasskey.mockResolvedValue(null);
    await expect(servicio.eliminarPasskey(actual(), 5, TOTP)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('tras un cambio renueva el acceso del cliente actual con la versión nueva', async function () {
    const { servicio, accesos, repositorio, factores } = preparar();
    const realizado = await servicio.regenerarCodigos(actual(), CODIGO);

    expect(realizado).toMatchObject({
      respuesta: { acceso: { metodo: 'central' } },
      cookie: 'cookie',
    });
    const entregados = realizado.respuesta.codigosRecuperacion as string[];
    expect(entregados).toHaveLength(10);
    expect(entregados).not.toContain('NUEVO');
    const [tx, , hashes] = repositorio.regenerarCodigos.mock.calls[0] as [
      unknown,
      unknown,
      string[],
    ];
    expect(tx).toBe(TX);
    expect(hashes).toHaveLength(10);
    expect(factores.avisar).toHaveBeenCalledWith('codigos_recuperacion_regenerados', ['a@b.test']);
    expect(accesos.emitir).toHaveBeenCalledWith(
      expect.objectContaining({ metodo: 'central', codigoEmpresa: 'bodega', empresaId: 3 }),
      8,
      true,
      TX,
    );
  });

  it('un código usado para reautenticarse se canjea con el cambio y devuelve su reemplazo', async function () {
    const { servicio, factores, repositorio, limites } = preparar();
    const quitado = await servicio.eliminarTotp(actual(), CODIGO);
    expect(quitado.respuesta.codigosRecuperacion).toEqual(['NUEVO']);
    expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    await expect(servicio.nuevoTotp(actual(), CODIGO)).resolves.toEqual({
      secreto: 'S',
      uri: 'otpauth://x',
      codigoReemplazo: 'NUEVO',
    });
    await expect(servicio.nuevoTotp(actual(), TOTP)).resolves.not.toHaveProperty('codigoReemplazo');

    repositorio.eliminarTotp.mockClear();
    factores.canjearCodigo.mockResolvedValue(null);
    await expect(servicio.eliminarTotp(actual(), CODIGO)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repositorio.eliminarTotp).not.toHaveBeenCalled();
    expect(limites.registrarFallo).toHaveBeenCalledTimes(1);
  });

  it('para otro flujo, comprobar un código no lo gasta hasta la transacción que lo usa', async function () {
    const { servicio, factores } = preparar();
    const factor = await servicio.verificarReautenticacion(actual(), CODIGO);
    expect(factor.codigoReemplazo).toBe('NUEVO');
    expect(factores.canjearCodigo).not.toHaveBeenCalled();
    const operacion = jest.fn().mockResolvedValue('hecho');
    await expect(factor.enTransaccion(operacion)).resolves.toBe('hecho');
    expect(factores.canjearCodigo).toHaveBeenCalledTimes(1);

    const conTotp = await servicio.verificarReautenticacion(actual(), TOTP);
    expect(conTotp.codigoReemplazo).toBeNull();
    await conTotp.enTransaccion(operacion);
    expect(factores.canjearCodigo).toHaveBeenCalledTimes(1);
  });

  it('la reautenticación con passkey exige un origen válido para WebAuthn', async function () {
    const { servicio, factores } = preparar();
    await expect(
      servicio.eliminarTotp(actual(), { tipo: 'passkey', respuesta: { id: 'x' } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(factores.verificarPasskey).not.toHaveBeenCalled();
  });
});
