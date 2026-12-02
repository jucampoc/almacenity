import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { AutenticacionPlataformaRepository } from '../autenticacion/autenticacion-plataforma.repository';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { cifrarSecreto, MENSAJE_CLAVE_MFA_REQUERIDA } from './cifrado-secretos';
import type { MfaPlataformaRepository, TotpRegistrado } from './mfa-plataforma.repository';
import { MfaPlataformaService } from './mfa-plataforma.service';
import { codigoTotp, generarSecretoTotp, pasoDeTiempo } from './totp';

const CLAVE = randomBytes(32);
const AHORA = Date.UTC(2026, 11, 1, 12, 0, 0);
const VENCE = new Date(AHORA + 3600_000);
const SESION: SesionPlataformaActual = {
  identificador: 'S'.repeat(43),
  operadorId: 9,
  versionCredencial: 1,
  mfaCompletado: false,
  venceEn: VENCE,
};

function configuracion(valores: Record<string, string | undefined>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

function preparar(
  opciones: {
    totp?: TotpRegistrado | null;
    confirmar?: 'rotada' | 'confirmada' | null;
    verificar?: boolean;
    regenerar?: boolean;
    clave?: string;
  } = {},
) {
  const llamadas: { metodo: string; argumentos: unknown[] }[] = [];
  function registrar(metodo: string, valor: unknown) {
    return function (...argumentos: unknown[]) {
      llamadas.push({ metodo, argumentos });
      return Promise.resolve(valor);
    };
  }
  const repositorio = {
    totp: registrar('totp', opciones.totp ?? null),
    confirmarTotp: registrar(
      'confirmarTotp',
      opciones.confirmar === undefined ? 'rotada' : opciones.confirmar,
    ),
    verificarTotp: registrar('verificarTotp', opciones.verificar ?? true),
    usarCodigoRecuperacion: registrar('usarCodigoRecuperacion', true),
    regenerarCodigos: registrar('regenerarCodigos', opciones.regenerar ?? true),
    registrarTotp: registrar('registrarTotp', true),
  } as unknown as MfaPlataformaRepository;
  const operadores = {
    buscarResumen: registrar('buscarResumen', { id: 9, nombre: 'Ana', correo: 'ana@p.co' }),
  } as unknown as AutenticacionPlataformaRepository;
  const servicio = new MfaPlataformaService(
    repositorio,
    operadores,
    configuracion({
      PLATAFORMA_CLAVE_MFA: 'clave' in opciones ? opciones.clave : CLAVE.toString('base64'),
    }),
  );
  return { servicio, llamadas };
}

describe('MfaPlataformaService', function () {
  const secreto = generarSecretoTotp();
  const codigo = codigoTotp(secreto, pasoDeTiempo(AHORA));

  it('confirma el TOTP pendiente con el paso exacto, entrega diez códigos y rota la sesión', async function () {
    const { servicio, llamadas } = preparar({
      totp: { secretoCifrado: cifrarSecreto(CLAVE, secreto, 9), confirmado: false },
    });

    const resultado = await servicio.confirmarTotp(SESION, codigo, AHORA);

    expect(resultado.codigosRecuperacion).toHaveLength(10);
    expect(resultado.sesionNueva).toEqual({
      identificador: expect.any(String) as string,
      venceEn: VENCE,
    });
    const confirmacion = llamadas.find(function (llamada) {
      return llamada.metodo === 'confirmarTotp';
    });
    expect(confirmacion?.argumentos[0]).toBe(hashDeIdentificadorSesion(SESION.identificador));
    expect(confirmacion?.argumentos[1]).toBe(
      hashDeIdentificadorSesion(resultado.sesionNueva?.identificador ?? ''),
    );
    expect(confirmacion?.argumentos[2]).toBe(pasoDeTiempo(AHORA));
    expect(JSON.stringify(confirmacion?.argumentos)).not.toContain(
      resultado.codigosRecuperacion[0],
    );
  });

  it('si la sesión ya tenía el MFA completo confirma sin rotar', async function () {
    const { servicio } = preparar({
      totp: { secretoCifrado: cifrarSecreto(CLAVE, secreto, 9), confirmado: false },
      confirmar: 'confirmada',
    });

    expect((await servicio.confirmarTotp(SESION, codigo, AHORA)).sesionNueva).toBeNull();
  });

  it.each([
    ['un código erróneo', { confirmado: false }, '000000'],
    ['un factor ya confirmado', { confirmado: true }, null],
    ['un secreto cifrado para otro operador', { confirmado: false, operador: 10 }, null],
  ])(
    'al confirmar, %s responde 400 o 503 sin llegar a la base',
    async function (_caso, datos, otro) {
      const operador = (datos as { operador?: number }).operador ?? 9;
      const { servicio, llamadas } = preparar({
        totp: {
          secretoCifrado: cifrarSecreto(CLAVE, secreto, operador),
          confirmado: datos.confirmado,
        },
      });

      const error = await servicio.confirmarTotp(SESION, otro ?? codigo, AHORA).catch(function (
        excepcion: unknown,
      ) {
        return excepcion;
      });

      expect(
        error instanceof BadRequestException || error instanceof ServiceUnavailableException,
      ).toBe(true);
      expect(
        llamadas.some(function (llamada) {
          return llamada.metodo === 'confirmarTotp';
        }),
      ).toBe(false);
    },
  );

  it('verificar con el MFA ya completo responde 409 sin consultar', async function () {
    const { servicio, llamadas } = preparar();

    await expect(
      servicio.verificarTotp({ ...SESION, mfaCompletado: true }, codigo, AHORA),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(llamadas).toEqual([]);
  });

  it('un paso repetido que la base rechaza responde 400', async function () {
    const { servicio } = preparar({
      totp: { secretoCifrado: cifrarSecreto(CLAVE, secreto, 9), confirmado: true },
      verificar: false,
    });

    await expect(servicio.verificarTotp(SESION, codigo, AHORA)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('un código de recuperación mal formado responde 400 sin consultar', async function () {
    const { servicio, llamadas } = preparar();

    await expect(servicio.usarCodigoRecuperacion(SESION, 'xx')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(llamadas).toEqual([]);
  });

  it('regenerar sin factor confirmado responde 409', async function () {
    const { servicio } = preparar({ regenerar: false });

    await expect(servicio.regenerarCodigos(SESION)).rejects.toBeInstanceOf(ConflictException);
  });

  it('sin clave MFA el registro responde 503 y en producción con plataforma no arranca', async function () {
    const { servicio } = preparar({ clave: undefined });

    await expect(servicio.registrarTotp(SESION)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(function () {
      return new MfaPlataformaService(
        {} as MfaPlataformaRepository,
        {} as AutenticacionPlataformaRepository,
        configuracion({ NODE_ENV: 'production', PLATAFORMA_ORIGEN: 'https://admin.a.co' }),
      );
    }).toThrow(MENSAJE_CLAVE_MFA_REQUERIDA);
  });

  it('el registro devuelve el secreto y el URI una sola vez y guarda solo el cifrado', async function () {
    const { servicio, llamadas } = preparar();

    const registro = await servicio.registrarTotp(SESION);

    const guardado = llamadas.find(function (llamada) {
      return llamada.metodo === 'registrarTotp';
    });
    expect(registro.uri).toContain(registro.secreto);
    expect(String(guardado?.argumentos[1])).not.toContain(registro.secreto);
  });
});
