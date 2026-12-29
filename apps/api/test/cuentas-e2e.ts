import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { PoolClient } from 'pg';
import request from 'supertest';
import type { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import type { MensajeTransaccional } from './../src/comun/correo/correo-transaccional';
import { PREFIJO_COOKIE_SEGURA } from './../src/seguridad/sesiones/reglas-sesiones';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E, TEXTOS_LEGALES_E2E } from './dominio-e2e';
import { poolPropietario } from './propietario';

export async function borrarSolicitudesInvitacionE2e(
  cliente: PoolClient,
  usuarios: string,
  parametros: unknown[] = [],
): Promise<void> {
  await cliente.query('ALTER TABLE solicitudes_invitacion DISABLE TRIGGER USER');
  await cliente.query(
    `DELETE FROM solicitudes_invitacion
     WHERE usuario_id IN (${usuarios}) OR solicitada_por IN (${usuarios})
       OR anulada_por IN (${usuarios})`,
    parametros,
  );
  await cliente.query('ALTER TABLE solicitudes_invitacion ENABLE TRIGGER USER');
}

export const ENCABEZADO_EMPRESA = 'X-Almacenity-Empresa';
export const ENCABEZADO_MFA = 'X-Almacenity-Mfa';
const PATRON_ENLACE = /(https?:\/\/[^\s#]+)#([A-Za-z0-9_-]{43})/;

export interface EnlaceRecibido {
  url: string;
  ruta: string;
  codigoEmpresa: string;
  token: string;
  mensaje: MensajeTransaccional;
}

export const ACEPTACIONES_E2E = {
  terminos: TEXTOS_LEGALES_E2E.terminos,
  avisoTratamiento: TEXTOS_LEGALES_E2E.avisoTratamiento,
};

export async function aceptarTextosE2e(usuarioId: number): Promise<void> {
  await poolPropietario().query(
    `INSERT INTO aceptaciones_cuenta (empresa_id, usuario_id, finalidad, version)
     SELECT u.empresa_id, u.id, t.finalidad::finalidad_aceptacion_cuenta, t.version
     FROM usuarios u, (VALUES ('terminos', $2), ('aviso_tratamiento', $3)) AS t(finalidad, version)
     WHERE u.id = $1`,
    [usuarioId, ACEPTACIONES_E2E.terminos, ACEPTACIONES_E2E.avisoTratamiento],
  );
}

export async function borrarAceptacionesE2e(prefijoTelefono: string): Promise<void> {
  await poolPropietario().query(
    `DELETE FROM aceptaciones_cuenta WHERE usuario_id IN
       (SELECT id FROM usuarios WHERE telefono LIKE $1)`,
    [`${prefijoTelefono}%`],
  );
}

export interface SesionCentral {
  cookie: string;
  codigoEmpresa: string;
}

export function mensajesPara(buzon: BuzonLocalCorreo, destinatario: string) {
  return buzon.mensajes().filter(function (mensaje) {
    return mensaje.destinatario === destinatario;
  });
}

export function enlaceRecibido(buzon: BuzonLocalCorreo, destinatario: string): EnlaceRecibido {
  const conEnlace = mensajesPara(buzon, destinatario).filter(function (mensaje) {
    return PATRON_ENLACE.test(mensaje.texto);
  });
  const mensaje = conEnlace[conEnlace.length - 1];
  if (!mensaje) {
    throw new Error(`No llegó ningún enlace a ${destinatario}`);
  }
  const coincidencia = PATRON_ENLACE.exec(mensaje.texto) as RegExpExecArray;
  const url = new URL(coincidencia[1]);
  return {
    url: `${coincidencia[1]}#${coincidencia[2]}`,
    ruta: url.pathname,
    codigoEmpresa: url.searchParams.get('empresa') ?? '',
    token: coincidencia[2],
    mensaje,
  };
}

export async function esperarMensaje(
  buzon: BuzonLocalCorreo,
  destinatario: string,
  cantidad = 1,
): Promise<MensajeTransaccional[]> {
  for (let intento = 0; intento < 100; intento += 1) {
    const recibidos = mensajesPara(buzon, destinatario);
    if (recibidos.length >= cantidad) {
      return recibidos;
    }
    await new Promise(function (resolver) {
      setTimeout(resolver, 20);
    });
  }
  return mensajesPara(buzon, destinatario);
}

export function cookieDeSesionCentral(respuesta: request.Response): string | null {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(PREFIJO_COOKIE_SEGURA);
  });
  if (!linea) {
    return null;
  }
  const par = linea.split(';')[0];
  return par.endsWith('=') ? null : par;
}

export function peticionCentral(
  app: INestApplication,
  metodo: 'get' | 'post' | 'patch' | 'put' | 'delete',
  ruta: string,
  sesion?: SesionCentral,
) {
  const peticion = request(app.getHttpServer() as Parameters<typeof request>[0])
    [metodo](ruta)
    .set('Host', HOST_CENTRAL_E2E)
    .set('Origin', ORIGEN_CENTRAL_E2E);
  if (sesion) {
    peticion.set('Cookie', sesion.cookie).set(ENCABEZADO_EMPRESA, sesion.codigoEmpresa);
  }
  return peticion;
}

export function datosActivacion(
  enlace: Pick<EnlaceRecibido, 'codigoEmpresa' | 'token'>,
  contrasena: string,
  nombre = 'Persona invitada e2e',
  nombreUsuario = `e2e-${randomUUID().slice(0, 8)}`,
) {
  return {
    codigoEmpresa: enlace.codigoEmpresa,
    token: enlace.token,
    nombre,
    nombreUsuario,
    contrasena,
    aceptaciones: ACEPTACIONES_E2E,
  };
}

export async function enrolarTotp(app: INestApplication, tokenIngreso: string) {
  const registro = await peticionCentral(app, 'post', '/api/seguridad/mfa/ingreso/totp')
    .set(ENCABEZADO_MFA, tokenIngreso)
    .expect(200);
  const secreto = (registro.body as { secreto: string }).secreto;
  const confirmacion = await peticionCentral(
    app,
    'post',
    '/api/seguridad/mfa/ingreso/totp/confirmar',
  )
    .set(ENCABEZADO_MFA, tokenIngreso)
    .send({
      codigo: codigoTotp(secreto, pasoDeTiempo(Date.now())),
      aceptaciones: ACEPTACIONES_E2E,
    })
    .expect(200);
  return { secreto, respuesta: confirmacion };
}

export function entrarCentral(
  app: INestApplication,
  codigoEmpresa: string,
  identificador: string,
  contrasena: string,
) {
  return peticionCentral(app, 'post', '/api/seguridad/entrada').send({
    codigoEmpresa,
    identificador,
    contrasena,
    aceptaciones: ACEPTACIONES_E2E,
  });
}

export async function verificarRecuperacionSinApi(
  tx: PoolClient,
  empresaId: number,
  usuarioId: number,
  correo: string,
): Promise<void> {
  await tx.query(
    `INSERT INTO correos_recuperacion_cuenta (empresa_id, usuario_id, correo) VALUES ($1, $2, $3)`,
    [empresaId, usuarioId, correo],
  );
  await tx.query(
    `INSERT INTO codigos_verificacion_cuenta
       (empresa_id, usuario_id, proposito, codigo_hash, creado_en, vence_en, usado_en, actualizado_en)
     VALUES ($1, $2, 'correo_recuperacion', $3, now(), now() + interval '10 minutes', now(), now())`,
    [empresaId, usuarioId, randomBytes(32).toString('hex')],
  );
  await tx.query(
    `UPDATE correos_recuperacion_cuenta SET verificado_en = now()
     WHERE empresa_id = $1 AND usuario_id = $2 AND correo = $3 AND verificado_en IS NULL`,
    [empresaId, usuarioId, correo],
  );
}
