import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SesionesCuentaService } from '../src/seguridad/sesiones/sesiones-cuenta.service';
import {
  MAXIMO_SESIONES_POR_CUENTA,
  PREFIJO_COOKIE_SEGURA,
} from '../src/seguridad/sesiones/reglas-sesiones';
import { ACEPTACIONES_E2E, ENCABEZADO_EMPRESA } from './cuentas-e2e';
import { HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E } from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';

interface DatosSesionE2e {
  codigoEmpresa: string;
  cookie: string;
}

const PREFIJO = 'sesion-cuenta-e2e:';
const TRANSPORTE_INSTALADO = Symbol.for('almacenity.sesion-cuenta-e2e');

export function instalarTransporteSesionE2e(): void {
  const prototipo = request.Test.prototype as unknown as {
    set: (nombre: string, valor: string) => unknown;
    get: (nombre: string) => string | undefined;
    [TRANSPORTE_INSTALADO]?: boolean;
  };
  if (prototipo[TRANSPORTE_INSTALADO]) {
    return;
  }
  const set = prototipo.set;
  prototipo.set = function (nombre: string, valor: string) {
    if (nombre.toLowerCase() === 'authorization' && valor.startsWith(`Bearer ${PREFIJO}`)) {
      const encabezados = encabezadosSesionE2e(valor.slice('Bearer '.length));
      for (const [clave, contenido] of Object.entries(encabezados)) {
        if ((clave !== 'Host' && clave !== 'Origin') || !this.get(clave)) {
          set.call(this, clave, contenido);
        }
      }
      return this;
    }
    return set.call(this, nombre, valor);
  };
  prototipo[TRANSPORTE_INSTALADO] = true;
}

function leerSesion(identificador: string): DatosSesionE2e {
  return JSON.parse(
    Buffer.from(identificador.slice(PREFIJO.length), 'base64url').toString('utf8'),
  ) as DatosSesionE2e;
}

export function encabezadosSesionE2e(identificador: string): Record<string, string> {
  const datos = leerSesion(identificador);
  return {
    Cookie: datos.cookie,
    [ENCABEZADO_EMPRESA]: datos.codigoEmpresa,
    Host: HOST_CENTRAL_E2E,
    Origin: ORIGEN_CENTRAL_E2E,
  };
}

async function dejarLugar(usuarioId: number): Promise<void> {
  await poolPropietario().query(
    `UPDATE sesiones_cuenta SET cerrada_en = CURRENT_TIMESTAMP, motivo_cierre = 'cierre'
     WHERE id IN (
       SELECT id FROM sesiones_cuenta
       WHERE usuario_id = $1 AND cerrada_en IS NULL
       ORDER BY id DESC OFFSET $2
     )`,
    [usuarioId, MAXIMO_SESIONES_POR_CUENTA - 1],
  );
}

async function asignarCodigoDePrueba(empresaId: number): Promise<string> {
  const codigo = `e2e-${randomBytes(6).toString('hex')}`;
  await poolPropietario().query(
    `INSERT INTO codigos_empresa (codigo, empresa_id, origen) VALUES ($1, $2, 'alta')`,
    [codigo, empresaId],
  );
  await poolPropietario().query('UPDATE empresas SET codigo_empresa = $1 WHERE id = $2', [
    codigo,
    empresaId,
  ]);
  return codigo;
}

export async function sesionCuentaE2e(
  app: INestApplication,
  telefono: string | undefined,
  empresaId?: number,
): Promise<string> {
  if (!telefono) {
    throw new Error('Falta el teléfono de la cuenta semilla para preparar una sesión e2e');
  }
  const cuenta = await clientePropietario().usuario.findFirstOrThrow({
    where: { telefono, ...(empresaId === undefined ? {} : { empresaId }) },
    select: { id: true, empresaId: true, empresa: { select: { codigoEmpresa: true } } },
  });
  await dejarLugar(cuenta.id);
  const creada = await app.get(SesionesCuentaService).crear({
    empresaId: cuenta.empresaId,
    usuarioId: cuenta.id,
    mfa: true,
    aceptaciones: ACEPTACIONES_E2E,
  });
  if (!creada) {
    throw new Error(`No se pudo preparar la sesión de la cuenta e2e ${cuenta.id}`);
  }
  const codigoEmpresa =
    cuenta.empresa.codigoEmpresa ?? (await asignarCodigoDePrueba(cuenta.empresaId));
  const datos: DatosSesionE2e = {
    codigoEmpresa,
    cookie: `${PREFIJO_COOKIE_SEGURA}${codigoEmpresa}=${creada.identificador}`,
  };
  return PREFIJO + Buffer.from(JSON.stringify(datos)).toString('base64url');
}

export async function respuestaSesionCuentaE2e(
  app: INestApplication,
  telefono: string | undefined,
  empresaId?: number,
): Promise<{
  status: number;
  body: { tokenAcceso: string; usuario: { id: number; nombre: string; clase: string } };
}> {
  if (!telefono) {
    throw new Error('Falta el teléfono de la cuenta semilla para preparar una sesión e2e');
  }
  const cuenta = await clientePropietario().usuario.findFirstOrThrow({
    where: { telefono, ...(empresaId === undefined ? {} : { empresaId }) },
    select: { id: true, nombre: true, clase: true },
  });
  return {
    status: 200,
    body: {
      tokenAcceso: await sesionCuentaE2e(app, telefono, empresaId),
      usuario: { id: cuenta.id, nombre: cuenta.nombre, clase: cuenta.clase },
    },
  };
}
