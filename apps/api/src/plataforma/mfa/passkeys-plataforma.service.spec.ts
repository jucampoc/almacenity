import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AutenticacionPlataformaRepository } from '../autenticacion/autenticacion-plataforma.repository';
import type { OrigenPlataformaService } from '../autenticacion/origen-plataforma.service';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  hashDeDesafio,
  identificadorUsuarioWebauthn,
  PasskeysPlataformaService,
} from './passkeys-plataforma.service';
import type {
  PasskeyGuardada,
  WebauthnPlataformaRepository,
} from './webauthn-plataforma.repository';

const SESION: SesionPlataformaActual = {
  identificador: 'S'.repeat(43),
  operadorId: 9,
  versionCredencial: 1,
  mfaCompletado: false,
  venceEn: new Date(Date.UTC(2026, 11, 1, 13, 0, 0)),
};

const PASSKEY: PasskeyGuardada = {
  credencialId: 'Y3JlZGVuY2lhbC1kZS1wcnVlYmE',
  clavePublica: new Uint8Array(77),
  contador: 0,
  transportes: ['internal'],
};

function preparar(
  opciones: { passkeys?: PasskeyGuardada[]; desafio?: boolean; fallar?: boolean } = {},
) {
  const llamadas: { metodo: string; argumentos: unknown[] }[] = [];
  function registrar(metodo: string, valor: unknown) {
    return function (...argumentos: unknown[]) {
      llamadas.push({ metodo, argumentos });
      return opciones.fallar ? Promise.reject(new Error('base caída')) : Promise.resolve(valor);
    };
  }
  const repositorio = {
    passkeys: registrar('passkeys', opciones.passkeys ?? []),
    crearDesafio: registrar('crearDesafio', opciones.desafio ?? true),
    registrar: registrar('registrar', 'rotada'),
    verificar: registrar('verificar', true),
  } as unknown as WebauthnPlataformaRepository;
  const operadores = {
    buscarResumen: function () {
      return Promise.resolve({ id: 9, nombre: 'Operador', correo: 'operador@prueba.co' });
    },
  } as unknown as AutenticacionPlataformaRepository;
  const origenes = {
    exigir: function () {
      return {
        origen: 'https://admin.almacenity.prueba',
        host: 'admin.almacenity.prueba',
        seguro: true,
      };
    },
  } as unknown as OrigenPlataformaService;
  return { servicio: new PasskeysPlataformaService(repositorio, operadores, origenes), llamadas };
}

describe('PasskeysPlataformaService', function () {
  it('el hash del desafío es SHA-256 hexadecimal y el identificador de usuario no expone el correo', function () {
    expect(hashDeDesafio('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(Buffer.from(identificadorUsuarioWebauthn(9)).toString()).toBe('operador-plataforma:9');
  });

  it('las opciones de registro exigen verificación de usuario, excluyen las existentes y guardan solo el hash del desafío', async function () {
    const { servicio, llamadas } = preparar({ passkeys: [PASSKEY] });
    const opciones = await servicio.opcionesRegistro(SESION);

    expect(opciones.rp.id).toBe('admin.almacenity.prueba');
    expect(opciones.attestation).toBe('none');
    expect(opciones.authenticatorSelection?.userVerification).toBe('required');
    expect(opciones.excludeCredentials).toEqual([
      expect.objectContaining({ id: PASSKEY.credencialId }),
    ]);
    const desafio = llamadas.find(function (llamada) {
      return llamada.metodo === 'crearDesafio';
    });
    expect(desafio?.argumentos).toEqual([
      hashDeIdentificadorSesion(SESION.identificador),
      'registro',
      hashDeDesafio(opciones.challenge),
    ]);
  });

  it('si la base no acepta el desafío responde 409', async function () {
    const { servicio } = preparar({ desafio: false });
    await expect(servicio.opcionesRegistro(SESION)).rejects.toBeInstanceOf(ConflictException);
  });

  it('la verificación exige MFA pendiente y al menos una passkey', async function () {
    await expect(
      preparar({ passkeys: [PASSKEY] }).servicio.opcionesVerificacion({
        ...SESION,
        mfaCompletado: true,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(preparar().servicio.opcionesVerificacion(SESION)).rejects.toBeInstanceOf(
      ConflictException,
    );
    const opciones = await preparar({ passkeys: [PASSKEY] }).servicio.opcionesVerificacion(SESION);
    expect(opciones.userVerification).toBe('required');
    expect(opciones.allowCredentials).toEqual([
      expect.objectContaining({ id: PASSKEY.credencialId }),
    ]);
  });

  it('una respuesta malformada o de una credencial ajena responde 400 sin tocar la base', async function () {
    const { servicio, llamadas } = preparar({ passkeys: [PASSKEY] });
    await expect(servicio.registrar(SESION, { id: 'x' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(servicio.verificar(SESION, { id: 'otra' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      servicio.verificar(SESION, { id: PASSKEY.credencialId, response: {} }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(
      llamadas.filter(function (llamada) {
        return llamada.metodo === 'registrar' || llamada.metodo === 'verificar';
      }),
    ).toEqual([]);
  });

  it('un error de la base responde 503', async function () {
    await expect(
      preparar({ fallar: true }).servicio.opcionesRegistro(SESION),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
