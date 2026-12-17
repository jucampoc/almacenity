import type { AlertasService } from '../../comun/alertas/alertas.service';
import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { descifrarConContexto } from '../../plataforma/mfa/cifrado-secretos';
import { codigoTotp, pasoDeTiempo } from '../../plataforma/mfa/totp';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { buscarCodigoGuardado, hashearCodigoGuardado } from './codigos-guardados';
import { FactoresMfaService } from './factores-mfa.service';
import { MENSAJE_CLAVE_MFA_CUENTAS_INVALIDA } from './mensajes-mfa';
import { CodigoNoCanjeado, CodigoYaUsado, type MfaCuentaRepository } from './mfa-cuenta.repository';
import { contextoCifradoTotp } from './reglas-mfa';

const CLAVE = randomBytes(32);
const CUENTA = { empresaId: 3, usuarioId: 9, ingresoId: 11 };
const CODIGO = 'ABCD-EFGH-IJKL-MNOP';
const TX = { tx: true };
const AHORA = Date.UTC(2026, 11, 3, 12, 0, 0);

function configuracion(valor: string | undefined): ConfigService {
  return {
    get: function () {
      return valor;
    },
  } as unknown as ConfigService;
}

function preparar(valor: string | undefined = CLAVE.toString('base64')) {
  const almacen: { cifrado: string | null } = { cifrado: null };
  const repositorio = {
    registrarTotpPendiente: jest.fn(function (_cuenta: unknown, cifrado: string) {
      almacen.cifrado = cifrado;
      return Promise.resolve(true);
    }),
    totp: jest.fn(function () {
      return Promise.resolve(
        almacen.cifrado ? { secretoCifrado: almacen.cifrado, ultimoPaso: null } : null,
      );
    }),
    confirmarTotp: jest.fn().mockResolvedValue({ version: 5 }),
    verificarTotp: jest.fn().mockResolvedValue({ version: 4 }),
    codigosVigentes: jest.fn().mockResolvedValue({ codigos: [], deshabilitados: false }),
    registrarFalloCodigo: jest.fn().mockResolvedValue(undefined),
    canjearCodigo: jest
      .fn()
      .mockResolvedValue({ version: 4, correos: ['ana@bodega.test', 'respaldo@ana.test'] }),
    enTransaccion: jest.fn(function (
      _empresa: number,
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    }),
    estado: jest.fn().mockResolvedValue({ passkeys: [], totp: false, codigosDisponibles: 0 }),
    verificarPasskey: jest.fn(),
  };
  const envio = { avisar: jest.fn().mockResolvedValue(undefined) };
  const tareas = new TareasCuentasService({
    emitirAgrupada: jest.fn(),
  } as unknown as AlertasService);
  const servicio = new FactoresMfaService(
    repositorio as unknown as MfaCuentaRepository,
    configuracion(valor),
    envio as unknown as EnvioEnlacesService,
    tareas,
  );
  return { servicio, repositorio, almacen, envio, tareas };
}

describe('FactoresMfaService', function () {
  it('sin CUENTAS_CLAVE_MFA el TOTP responde 503 y una clave inválida impide arrancar', async function () {
    const { servicio } = preparar('');
    await expect(servicio.nuevoTotp(CUENTA, 'ana@ejemplo.test')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(function () {
      preparar('corta');
    }).toThrow(MENSAJE_CLAVE_MFA_CUENTAS_INVALIDA);
  });

  it('guarda el secreto TOTP cifrado y ligado a la empresa y la cuenta', async function () {
    const { servicio, almacen } = preparar();
    const registro = await servicio.nuevoTotp(CUENTA, 'ana@ejemplo.test (bodega)');

    expect(registro?.uri).toMatch(/^otpauth:\/\/totp\/Almacenity%3Aana%40ejemplo\.test/);
    const cifrado = almacen.cifrado as string;
    expect(cifrado).not.toContain(registro?.secreto);
    expect(descifrarConContexto(CLAVE, cifrado, contextoCifradoTotp(3, 9))).toBe(registro?.secreto);
    expect(function () {
      descifrarConContexto(CLAVE, cifrado, contextoCifradoTotp(4, 9));
    }).toThrow();
  });

  it('confirma con un código válido y entrega códigos de recuperación guardando solo sus hashes', async function () {
    const { servicio, repositorio } = preparar();
    const registro = await servicio.nuevoTotp(CUENTA, 'ana');
    const codigo = codigoTotp(registro!.secreto, pasoDeTiempo(AHORA));

    const resultado = await servicio.confirmarTotp(CUENTA, codigo, true, AHORA);

    expect(resultado?.version).toBe(5);
    expect(resultado?.codigos).toHaveLength(10);
    const [, paso, hashes] = repositorio.confirmarTotp.mock.calls[0] as [unknown, number, string[]];
    expect(paso).toBe(pasoDeTiempo(AHORA));
    expect(hashes).toHaveLength(10);
    await expect(
      buscarCodigoGuardado(resultado!.codigos![9], [{ id: 1, hash: hashes[9] }]),
    ).resolves.toBe(1);
    expect(hashes).not.toContain(resultado!.codigos![0]);
  });

  it('un código TOTP incorrecto no confirma nada', async function () {
    const { servicio, repositorio } = preparar();
    const registro = await servicio.nuevoTotp(CUENTA, 'ana');
    const codigo = codigoTotp(registro!.secreto, pasoDeTiempo(AHORA) + 5);

    await expect(servicio.confirmarTotp(CUENTA, codigo, true, AHORA)).resolves.toBeNull();
    await expect(servicio.verificarTotp(CUENTA, '000000', AHORA)).resolves.toBeNull();
    expect(repositorio.confirmarTotp).not.toHaveBeenCalled();
    expect(repositorio.verificarTotp).not.toHaveBeenCalled();
  });

  it('reconocer un código no lo gasta y prepara un reemplazo distinto ya con su hash', async function () {
    const { servicio, repositorio } = preparar();
    repositorio.codigosVigentes.mockResolvedValue({
      codigos: [{ id: 5, hash: await hashearCodigoGuardado(CODIGO) }],
      deshabilitados: false,
    });
    const reconocido = await servicio.reconocerCodigo(CUENTA, CODIGO);

    expect(reconocido?.id).toBe(5);
    expect(reconocido?.reemplazo).not.toBe(CODIGO);
    await expect(
      buscarCodigoGuardado(reconocido!.reemplazo, [{ id: 1, hash: reconocido!.hashReemplazo }]),
    ).resolves.toBe(1);
    expect(repositorio.registrarFalloCodigo).not.toHaveBeenCalled();
    await expect(servicio.reconocerCodigo(CUENTA, 'AAAA-BBBB-CCCC-DDDD')).resolves.toBeNull();
    expect(repositorio.registrarFalloCodigo).toHaveBeenCalledTimes(1);
    expect(repositorio.canjearCodigo).not.toHaveBeenCalled();
  });

  it('con el conjunto deshabilitado un código correcto se trata como uno equivocado', async function () {
    const { servicio, repositorio } = preparar();
    repositorio.codigosVigentes.mockResolvedValue({
      codigos: [{ id: 5, hash: await hashearCodigoGuardado(CODIGO) }],
      deshabilitados: true,
    });
    await expect(servicio.reconocerCodigo(CUENTA, CODIGO)).resolves.toBeNull();
    expect(repositorio.registrarFalloCodigo).toHaveBeenCalledWith(CUENTA);
  });

  describe('canje de un código reconocido', function () {
    const RECONOCIDO = { id: 5, reemplazo: 'QRST-UVWX-YZ23-4567', hashReemplazo: 'hash-nuevo' };

    it('canjea, ejecuta la operación en la misma transacción y avisa después, sin el código', async function () {
      const { servicio, repositorio, envio, tareas } = preparar();
      const operacion = jest.fn(function () {
        expect(envio.avisar).not.toHaveBeenCalled();
        return Promise.resolve('hecho');
      });

      await expect(servicio.canjearCodigo(CUENTA, RECONOCIDO, operacion)).resolves.toEqual({
        resultado: 'hecho',
      });
      await tareas.esperar();
      expect(repositorio.canjearCodigo).toHaveBeenCalledWith(TX, CUENTA, 5, 'hash-nuevo');
      expect(operacion).toHaveBeenCalledWith(TX, 4);
      expect(envio.avisar.mock.calls).toEqual([
        ['codigo_recuperacion_usado', 'ana@bodega.test'],
        ['codigo_recuperacion_usado', 'respaldo@ana.test'],
      ]);
    });

    it('si ya se canjeó devuelve null y, si la operación falla, el error sale y no hay aviso', async function () {
      const { servicio, repositorio, envio, tareas } = preparar();
      const fallo = new Error('sin sesión');
      await expect(
        servicio.canjearCodigo(CUENTA, RECONOCIDO, function () {
          return Promise.reject(fallo);
        }),
      ).rejects.toBe(fallo);
      repositorio.canjearCodigo.mockRejectedValue(new CodigoNoCanjeado());
      const operacion = jest.fn();
      await expect(servicio.canjearCodigo(CUENTA, RECONOCIDO, operacion)).resolves.toBeNull();
      await tareas.esperar();
      expect(operacion).not.toHaveBeenCalled();
      expect(envio.avisar).not.toHaveBeenCalled();
      expect(repositorio.registrarFalloCodigo).not.toHaveBeenCalled();
    });

    it('perder la carrera por un código ya usado cuenta como un fallo', async function () {
      const { servicio, repositorio } = preparar();
      repositorio.canjearCodigo.mockRejectedValue(new CodigoYaUsado());
      await expect(servicio.canjearCodigo(CUENTA, RECONOCIDO, jest.fn())).resolves.toBeNull();
      expect(repositorio.registrarFalloCodigo).toHaveBeenCalledTimes(1);
    });

    it('sin correo verificado no hay aviso, y un fallo del envío no deshace el canje', async function () {
      const { servicio, repositorio, envio, tareas } = preparar();
      function listo() {
        return Promise.resolve(true);
      }
      repositorio.canjearCodigo.mockResolvedValueOnce({ version: 4, correos: [] });
      await servicio.canjearCodigo(CUENTA, RECONOCIDO, listo);
      await tareas.esperar();
      expect(envio.avisar).not.toHaveBeenCalled();
      envio.avisar.mockRejectedValue(new Error('proveedor caído'));
      await expect(servicio.canjearCodigo(CUENTA, RECONOCIDO, listo)).resolves.toEqual({
        resultado: true,
      });
      await tareas.esperar();
    });
  });

  it('una passkey que no es de la cuenta no se verifica', async function () {
    const { servicio, repositorio } = preparar();
    await expect(
      servicio.verificarPasskey(
        CUENTA,
        { origen: 'https://app.almacenity.test', rpId: 'almacenity.test' },
        { id: 'ajena' },
      ),
    ).resolves.toBeNull();
    await expect(
      servicio.opcionesAutenticacion(CUENTA, {
        origen: 'https://app.almacenity.test',
        rpId: 'almacenity.test',
      }),
    ).resolves.toBeNull();
    expect(repositorio.verificarPasskey).not.toHaveBeenCalled();
  });
});
