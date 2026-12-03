import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { descifrarConContexto } from '../../plataforma/mfa/cifrado-secretos';
import { hashDeCodigoRecuperacion } from '../../plataforma/mfa/codigos-recuperacion';
import { codigoTotp, pasoDeTiempo } from '../../plataforma/mfa/totp';
import { FactoresMfaService } from './factores-mfa.service';
import { MENSAJE_CLAVE_MFA_CUENTAS_INVALIDA } from './mensajes-mfa';
import type { MfaCuentaRepository } from './mfa-cuenta.repository';
import { contextoCifradoTotp } from './reglas-mfa';

const CLAVE = randomBytes(32);
const CUENTA = { empresaId: 3, usuarioId: 9, ingresoId: 11 };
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
    usarCodigo: jest.fn().mockResolvedValue({ version: 4 }),
    regenerarCodigos: jest.fn().mockResolvedValue({ version: 6 }),
    estado: jest.fn().mockResolvedValue({ passkeys: [], totp: false, codigosDisponibles: 0 }),
    verificarPasskey: jest.fn(),
  };
  const servicio = new FactoresMfaService(
    repositorio as unknown as MfaCuentaRepository,
    configuracion(valor),
  );
  return { servicio, repositorio, almacen };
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
    expect(hashes).toEqual(
      resultado!.codigos!.map(function (c) {
        return hashDeCodigoRecuperacion(c);
      }),
    );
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

  it('el código de recuperación se compara por su hash y uno mal formado no consulta', async function () {
    const { servicio, repositorio } = preparar();
    await servicio.usarCodigo(CUENTA, 'ABCD-EFGH-IJKL-MNOP');
    expect(repositorio.usarCodigo).toHaveBeenCalledWith(
      CUENTA,
      hashDeCodigoRecuperacion('ABCD-EFGH-IJKL-MNOP'),
    );
    repositorio.usarCodigo.mockClear();
    await expect(servicio.usarCodigo(CUENTA, '!!')).resolves.toBeNull();
    expect(repositorio.usarCodigo).not.toHaveBeenCalled();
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
