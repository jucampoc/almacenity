import request, { Test } from 'supertest';
import type { Response } from 'supertest';
import {
  generarCodigoRecuperacion,
  hashDeCodigoRecuperacion,
} from './../src/plataforma/mfa/codigos-recuperacion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { ACEPTACIONES_E2E } from './cuentas-e2e';
import { ORIGEN_CENTRAL_E2E } from './dominio-e2e';
import { poolPropietario } from './propietario';

const RUTA_INICIO_HEREDADO = '/api/seguridad/iniciar-sesion';
const RUTA_ENTRADA_CENTRAL = '/api/seguridad/entrada';
const RUTA_ACTIVACION = '/api/seguridad/activacion';
const RUTA_INGRESO = '/api/seguridad/mfa/ingreso';

interface IngresoPendiente {
  token: string;
  requiere: 'enrolamiento' | 'verificacion';
}

interface PeticionOriginal {
  app: unknown;
  host: string | undefined;
  cookies: string | undefined;
  central: boolean;
}

type Asercion = (this: Test, error: unknown, respuesta: Response, fn: unknown) => void;

let activo = true;

export function desactivarMfaAutomatico(): void {
  activo = false;
}

export function reactivarMfaAutomatico(): void {
  activo = true;
}

function rutaDe(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function preparar(original: PeticionOriginal, metodo: 'get' | 'post', ruta: string, token: string) {
  const peticion = request(original.app as Parameters<typeof request>[0])
    [metodo](`${RUTA_INGRESO}${ruta}`)
    .set('X-Almacenity-Mfa', token);
  if (original.host) {
    peticion.set('Host', original.host);
  }
  if (original.central) {
    peticion.set('Origin', ORIGEN_CENTRAL_E2E);
  }
  if (original.cookies) {
    peticion.set('Cookie', original.cookies);
  }
  return peticion;
}

async function agregarCodigo(token: string): Promise<string> {
  const codigo = generarCodigoRecuperacion();
  const empresaId = Number(token.split('.')[0]);
  const cliente = await poolPropietario().connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [String(empresaId)]);
    await cliente.query(
      `DELETE FROM mfa_codigos_recuperacion_cuenta c USING mfa_ingresos_cuenta i
       WHERE c.empresa_id = i.empresa_id AND c.usuario_id = i.usuario_id
         AND i.empresa_id = $1 AND i.identificador_hash = encode(sha256(convert_to($2, 'UTF8')), 'hex')`,
      [empresaId, token],
    );
    await cliente.query(
      `INSERT INTO mfa_codigos_recuperacion_cuenta (empresa_id, usuario_id, codigo_hash)
       SELECT i.empresa_id, i.usuario_id, $2
       FROM mfa_ingresos_cuenta i
       WHERE i.empresa_id = $1 AND i.identificador_hash = encode(sha256(convert_to($3, 'UTF8')), 'hex')`,
      [empresaId, hashDeCodigoRecuperacion(codigo), token],
    );
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
  return codigo;
}

async function completar(original: PeticionOriginal, ingreso: IngresoPendiente) {
  const aceptaciones = original.central ? ACEPTACIONES_E2E : undefined;
  let respuesta: Response;
  if (ingreso.requiere === 'enrolamiento') {
    const registro = await preparar(original, 'post', '/totp', ingreso.token).expect(200);
    const secreto = (registro.body as { secreto: string }).secreto;
    respuesta = await preparar(original, 'post', '/totp/confirmar', ingreso.token)
      .send({ codigo: codigoTotp(secreto, pasoDeTiempo(Date.now())), aceptaciones })
      .expect(200);
  } else {
    const codigo = await agregarCodigo(ingreso.token);
    respuesta = await preparar(original, 'post', '/recuperacion', ingreso.token)
      .send({ codigo, aceptaciones })
      .expect(200);
  }
  return respuesta;
}

function reemplazarCuerpo(respuesta: Response, cuerpo: unknown): void {
  const texto = JSON.stringify(cuerpo);
  Object.defineProperty(respuesta, 'body', { value: cuerpo, configurable: true, writable: true });
  Object.defineProperty(respuesta, 'text', { value: texto, configurable: true, writable: true });
}

const asercionOriginal = (Test.prototype as unknown as { assert: Asercion }).assert;

(Test.prototype as unknown as { assert: Asercion }).assert = function (error, respuesta, fn) {
  const prueba = this as Test & {
    method: string;
    url: string;
    app: unknown;
    get(campo: string): string | undefined;
  };
  const cuerpo = respuesta?.body as { mfa?: IngresoPendiente; codigoEmpresa?: string } | undefined;
  const ruta = prueba.method === 'POST' ? rutaDe(prueba.url) : '';
  const central = ruta === RUTA_ENTRADA_CENTRAL || ruta === RUTA_ACTIVACION;
  if (
    !activo ||
    !cuerpo?.mfa ||
    respuesta.status !== 200 ||
    (ruta !== RUTA_INICIO_HEREDADO && !central)
  ) {
    asercionOriginal.call(prueba, error, respuesta, fn);
    return;
  }
  const original: PeticionOriginal = {
    app: prueba.app,
    host: prueba.get('Host'),
    cookies: prueba.get('Cookie'),
    central,
  };
  completar(original, cuerpo.mfa).then(
    function (completada) {
      const acceso = (completada.body as { acceso: Record<string, unknown> }).acceso;
      if (central) {
        respuesta.headers['set-cookie'] = completada.headers['set-cookie'];
        reemplazarCuerpo(respuesta, {
          codigoEmpresa: acceso.codigoEmpresa,
          venceEn: acceso.venceEn,
        });
      } else {
        reemplazarCuerpo(respuesta, { tokenAcceso: acceso.tokenAcceso, usuario: acceso.usuario });
      }
      asercionOriginal.call(prueba, error, respuesta, fn);
    },
    function (fallo: unknown) {
      asercionOriginal.call(prueba, fallo, respuesta, fn);
    },
  );
};
