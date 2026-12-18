import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AceptacionesAccesoService } from '../cuentas/aceptaciones-acceso.service';
import { AceptacionesPendientes } from '../cuentas/aceptaciones-pendientes';
import {
  DemasiadosIntentosCuenta,
  type LimitesCuentasService,
} from '../limites-cuentas/limites-cuentas.service';
import type { AccesoCuentaService } from './acceso-cuenta.service';
import type { ContextoMfaService, PeticionMfa } from './contexto-mfa.service';
import type { FactoresMfaService } from './factores-mfa.service';
import { IngresosMfaService } from './ingresos-mfa.service';
import type { MfaCuentaRepository } from './mfa-cuenta.repository';
import { generarTokenIngreso, hashSha256 } from './reglas-mfa';

const TOKEN = generarTokenIngreso(3);
const VENCE = new Date('2026-12-03T12:10:00Z');
const TERMINOS = {
  finalidad: 'terminos' as const,
  version: 'prueba-1',
  url: 'https://ejemplo.test/terminos',
};
const TX = { tx: true };
const ACCESO = { metodo: 'heredado', tokenAcceso: 'jwt', usuario: { id: 9 } };

function preparar(metodo: 'central' | 'heredado', tieneFactor: boolean) {
  const repositorio = {
    crearIngreso: jest.fn().mockResolvedValue({ resultado: 'creado', venceEn: VENCE, tieneFactor }),
    buscarIngreso: jest.fn().mockResolvedValue({
      id: 11,
      empresaId: 3,
      usuarioId: 9,
      metodo,
      versionCredencial: 2,
      venceEn: VENCE,
      tieneFactor,
    }),
    datosCuenta: jest.fn().mockResolvedValue({
      nombre: 'Ana',
      correo: 'ana@ejemplo.test',
      telefono: '3000000000',
      codigoEmpresa: 'bodega',
      empresaOperativa: true,
    }),
    totp: jest.fn().mockResolvedValue({ secretoCifrado: 'x', ultimoPaso: null }),
  };
  const factores = {
    estado: jest.fn().mockResolvedValue({ passkeys: [{}], totp: true, codigosDisponibles: 7 }),
    nuevoTotp: jest.fn().mockResolvedValue({ secreto: 'S', uri: 'otpauth://x' }),
    confirmarTotp: jest.fn().mockResolvedValue({ version: 3, codigos: ['A'] }),
    verificarTotp: jest.fn().mockResolvedValue({ version: 2 }),
    reconocerCodigo: jest
      .fn()
      .mockResolvedValue({ id: 5, reemplazo: 'NUEVO', hashReemplazo: 'hash' }),
    canjearCodigo: jest.fn(async function (
      _cuenta: unknown,
      _codigo: unknown,
      operacion: (tx: unknown, version: number) => Promise<unknown>,
    ): Promise<{ resultado: unknown } | null> {
      return { resultado: await operacion(TX, 2) };
    }),
    opcionesRegistro: jest.fn(),
    verificarPasskey: jest.fn(),
  };
  const accesos = {
    emitir: jest.fn().mockResolvedValue({ acceso: ACCESO, cookie: null }),
  };
  const limites = {
    exigir: jest.fn().mockResolvedValue(undefined),
    registrarFallo: jest.fn(),
    registrarExito: jest.fn(),
  };
  const contexto = {
    origenCentral: { origen: 'https://app.almacenity.test', seguro: true },
    esHostCentral: jest.fn(function (host: string) {
      return host === 'app.almacenity.test';
    }),
    esOrigenCentral: jest.fn(function (origen: unknown) {
      return origen === 'https://app.almacenity.test';
    }),
    esHostDeEmpresa: jest.fn(function (host: string, empresaId: number) {
      return Promise.resolve(host === 'bodega.almacenity.test' && empresaId === 3);
    }),
    webauthnCentral: jest.fn().mockReturnValue({
      origen: 'https://app.almacenity.test',
      rpId: 'almacenity.test',
    }),
    webauthnHeredado: jest.fn().mockReturnValue(null),
  };
  const aceptaciones = {
    exigirTextos: jest.fn().mockReturnValue([TERMINOS]),
    pendientes: jest.fn().mockResolvedValue([TERMINOS]),
    exigir: jest.fn().mockResolvedValue(undefined),
  };
  const servicio = new IngresosMfaService(
    repositorio as unknown as MfaCuentaRepository,
    factores as unknown as FactoresMfaService,
    accesos as unknown as AccesoCuentaService,
    limites as unknown as LimitesCuentasService,
    contexto as unknown as ContextoMfaService,
    aceptaciones as unknown as AceptacionesAccesoService,
  );
  return { servicio, repositorio, factores, accesos, limites, aceptaciones };
}

function peticion(cambios: Partial<PeticionMfa> = {}): PeticionMfa {
  return {
    hostname: 'bodega.almacenity.test',
    metodoHttp: 'POST',
    origen: 'https://bodega.almacenity.test',
    ip: '203.0.113.5',
    agente: 'Navegador',
    cookies: undefined,
    token: TOKEN,
    ...cambios,
  };
}

const CENTRAL = {
  hostname: 'app.almacenity.test',
  origen: 'https://app.almacenity.test',
};

describe('IngresosMfaService', function () {
  it('crea el ingreso guardando solo el hash del token y dice qué falta', async function () {
    const { servicio, repositorio } = preparar('heredado', false);
    const ingreso = await servicio.crear({ empresaId: 3, usuarioId: 9, metodo: 'heredado' });

    expect(ingreso?.token).toMatch(/^3\./);
    expect(ingreso).toMatchObject({ venceEn: VENCE.toISOString(), requiere: 'enrolamiento' });
    expect(repositorio.crearIngreso).toHaveBeenCalledWith(
      expect.objectContaining({ identificadorHash: hashSha256(ingreso!.token) }),
      undefined,
    );
    repositorio.crearIngreso.mockResolvedValue({ resultado: 'cuenta_no_vigente' });
    await expect(
      servicio.crear({ empresaId: 3, usuarioId: 9, metodo: 'heredado' }),
    ).resolves.toBeNull();
  });

  it.each([
    ['sin token', { token: undefined }],
    ['con un token mal formado', { token: 'x' }],
    ['desde el host de otra empresa', { hostname: 'otra.almacenity.test' }],
    ['desde el origen central', CENTRAL],
  ])('el ingreso heredado responde 401 %s', async function (_caso, cambios) {
    const { servicio, factores } = preparar('heredado', true);
    await expect(servicio.verificarTotp(peticion(cambios), '123456')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(factores.verificarTotp).not.toHaveBeenCalled();
  });

  it('un token que no corresponde a un ingreso vigente responde 401', async function () {
    const { servicio, repositorio } = preparar('heredado', true);
    repositorio.buscarIngreso.mockResolvedValue(null);
    await expect(servicio.estado(peticion())).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('el ingreso central exige su host y, al escribir, su origen; el MFA de una empresa no autentica otra', async function () {
    const { servicio, accesos } = preparar('central', true);
    await expect(servicio.verificarTotp(peticion(), '123456')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      servicio.verificarTotp(peticion({ ...CENTRAL, origen: 'https://otro.test' }), '123456'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await servicio.verificarTotp(peticion(CENTRAL), '123456');
    expect(accesos.emitir).toHaveBeenCalledWith(
      expect.objectContaining({ metodo: 'central', empresaId: 3, codigoEmpresa: 'bodega' }),
      2,
      true,
    );
  });

  it('el ingreso central se rechaza si la empresa dejó de estar operativa', async function () {
    const { servicio, repositorio } = preparar('central', true);
    repositorio.datosCuenta.mockResolvedValue({
      nombre: 'Ana',
      correo: 'ana@ejemplo.test',
      telefono: '3000000000',
      codigoEmpresa: 'bodega',
      empresaOperativa: false,
    });
    await expect(servicio.estado(peticion(CENTRAL))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('sin factor solo permite enrolar; con factor solo permite verificar', async function () {
    const sinFactor = preparar('heredado', false);
    await expect(sinFactor.servicio.verificarTotp(peticion(), '1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(sinFactor.servicio.usarCodigo(peticion(), '1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    const conFactor = preparar('heredado', true);
    await expect(conFactor.servicio.nuevoTotp(peticion())).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(conFactor.servicio.confirmarTotp(peticion(), '1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('al confirmar el primer TOTP entrega el acceso y los códigos de recuperación', async function () {
    const { servicio, accesos, limites } = preparar('heredado', false);
    const realizado = await servicio.confirmarTotp(peticion(), '123456');

    expect(realizado.respuesta).toEqual({ acceso: ACCESO, codigosRecuperacion: ['A'] });
    expect(accesos.emitir).toHaveBeenCalledWith(
      { metodo: 'heredado', empresaId: 3, usuarioId: 9 },
      3,
      true,
    );
    expect(limites.registrarExito).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: 'verificacion_mfa', empresa: 'empresa-3' }),
    );
  });

  it('solo el ingreso central completado quita el bloqueo de inicio de sesión de esa cuenta (D225)', async function () {
    const inicio = {
      operacion: 'inicio_sesion',
      ip: '203.0.113.5',
      empresa: 'bodega',
      correo: 'ana@ejemplo.test',
    };
    const { servicio, factores, limites } = preparar('central', true);
    factores.reconocerCodigo.mockResolvedValueOnce(null);
    await expect(servicio.usarCodigo(peticion(CENTRAL), 'X')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(limites.registrarExito).not.toHaveBeenCalled();
    await servicio.usarCodigo(peticion(CENTRAL), 'A');
    expect(limites.registrarExito).toHaveBeenCalledWith(inicio);

    const heredado = preparar('heredado', true);
    await heredado.servicio.usarCodigo(peticion(), 'A');
    expect(heredado.limites.registrarExito).toHaveBeenCalledTimes(1);
  });

  it('un código incorrecto cuenta un fallo y no emite acceso', async function () {
    const { servicio, factores, accesos, limites } = preparar('heredado', true);
    factores.reconocerCodigo.mockResolvedValueOnce(null);

    await expect(servicio.usarCodigo(peticion(), 'AAAA')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(factores.canjearCodigo).not.toHaveBeenCalled();
    factores.canjearCodigo.mockResolvedValueOnce(null);
    await expect(servicio.usarCodigo(peticion(), 'AAAA')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(limites.registrarFallo).toHaveBeenCalledTimes(2);
    expect(accesos.emitir).not.toHaveBeenCalled();
  });

  it('el código de recuperación emite el acceso en la transacción del canje y entrega su reemplazo', async function () {
    const { servicio, accesos, limites } = preparar('heredado', true);
    await expect(servicio.usarCodigo(peticion(), 'AAAA')).resolves.toEqual({
      respuesta: { acceso: ACCESO, codigosRecuperacion: ['NUEVO'] },
      cookie: null,
    });
    expect(accesos.emitir.mock.calls).toEqual([
      [{ metodo: 'heredado', empresaId: 3, usuarioId: 9 }, 2, true, TX],
    ]);
    limites.registrarExito.mockClear();

    const sinSesion = new ConflictException();
    accesos.emitir.mockRejectedValue(sinSesion);
    await expect(servicio.usarCodigo(peticion(), 'AAAA')).rejects.toBe(sinSesion);
    expect(limites.registrarFallo).not.toHaveBeenCalled();
    expect(limites.registrarExito).not.toHaveBeenCalled();
  });

  it('con el límite alcanzado no verifica el factor', async function () {
    const { servicio, factores, limites } = preparar('heredado', true);
    limites.exigir.mockRejectedValue(new DemasiadosIntentosCuenta(60));

    await expect(servicio.verificarTotp(peticion(), '123456')).rejects.toBeInstanceOf(
      DemasiadosIntentosCuenta,
    );
    expect(factores.verificarTotp).not.toHaveBeenCalled();
  });

  it('sin un origen válido para WebAuthn las passkeys responden 400', async function () {
    const { servicio, factores } = preparar('heredado', false);
    await expect(servicio.opcionesRegistro(peticion())).rejects.toBeInstanceOf(BadRequestException);
    expect(factores.opcionesRegistro).not.toHaveBeenCalled();
  });

  it.each([
    ['verificarTotp', 'verificarTotp'],
    ['usarCodigo', 'reconocerCodigo'],
    ['confirmarTotp', 'confirmarTotp'],
  ] as const)(
    'en la entrada central %s sin las aceptaciones vigentes no toca el factor, los límites ni emite acceso',
    async function (operacion, comprobacion) {
      const { servicio, factores, accesos, limites, aceptaciones } = preparar(
        'central',
        operacion !== 'confirmarTotp',
      );
      const pendientes = new AceptacionesPendientes([TERMINOS], false);
      aceptaciones.exigir.mockRejectedValue(pendientes);

      await expect(servicio[operacion](peticion(CENTRAL), '123456')).rejects.toBe(pendientes);
      expect(factores[comprobacion]).not.toHaveBeenCalled();
      expect(limites.exigir).not.toHaveBeenCalled();
      expect(accesos.emitir).not.toHaveBeenCalled();
    },
  );

  it('entrega las aceptaciones recibidas a la transacción que confirma el factor', async function () {
    const { servicio, factores } = preparar('central', true);
    await servicio.verificarTotp(peticion(CENTRAL), '123456', { terminos: 'prueba-1' });
    expect(factores.verificarTotp).toHaveBeenCalledWith(
      expect.objectContaining({
        aceptaciones: { textos: [TERMINOS], recibidas: { terminos: 'prueba-1' } },
      }),
      '123456',
    );
  });

  it('el estado informa los textos pendientes solo en la entrada central', async function () {
    const central = preparar('central', true);
    await expect(central.servicio.estado(peticion(CENTRAL))).resolves.toMatchObject({
      aceptaciones: [TERMINOS],
    });
    const heredado = preparar('heredado', true);
    await expect(heredado.servicio.estado(peticion())).resolves.toMatchObject({ aceptaciones: [] });
    await heredado.servicio.verificarTotp(peticion(), '123456');
    expect(heredado.aceptaciones.exigir).not.toHaveBeenCalled();
    expect(heredado.aceptaciones.exigirTextos).not.toHaveBeenCalled();
  });
});
