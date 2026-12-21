import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Test } from 'supertest';
import { SesionesCuentaService } from '../src/seguridad/sesiones/sesiones-cuenta.service';
import { cookieDeSesionCuenta } from '../src/seguridad/sesiones/reglas-sesiones';
import { ACEPTACIONES_E2E, ENCABEZADO_EMPRESA } from './cuentas-e2e';
import { clientePropietario } from './propietario';

interface DatosSesionE2e {
  codigoEmpresa: string;
  cookie: string;
}

const PREFIJO = 'sesion-cuenta-e2e:';
const TRANSPORTE_INSTALADO = Symbol.for('almacenity.sesion-cuenta-e2e');

export function instalarTransporteSesionE2e(): void {
  const prototipo = request.Test.prototype as unknown as {
    set: (nombre: string, valor: string) => unknown;
    [TRANSPORTE_INSTALADO]?: boolean;
  };
  if (prototipo[TRANSPORTE_INSTALADO]) {
    return;
  }
  const set = prototipo.set;
  prototipo.set = function (nombre: string, valor: string) {
    if (nombre.toLowerCase() === 'authorization' && valor.startsWith(`Bearer ${PREFIJO}`)) {
      const datos = leerSesion(valor.slice('Bearer '.length));
      set.call(this, 'Cookie', datos.cookie);
      return set.call(this, ENCABEZADO_EMPRESA, datos.codigoEmpresa);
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
  const creada = await app.get(SesionesCuentaService).crear({
    empresaId: cuenta.empresaId,
    usuarioId: cuenta.id,
    mfa: true,
    aceptaciones: ACEPTACIONES_E2E,
  });
  if (!creada) {
    throw new Error(`No se pudo preparar la sesión de la cuenta e2e ${cuenta.id}`);
  }
  const datos: DatosSesionE2e = {
    codigoEmpresa: cuenta.empresa.codigoEmpresa,
    cookie: cookieDeSesionCuenta(
      cuenta.empresa.codigoEmpresa,
      false,
      creada.identificador,
      creada.venceEn,
    ).split(';')[0],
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

export function autenticarSesionE2e(peticion: Test, identificador: string): Test {
  if (!identificador.startsWith(PREFIJO)) {
    return peticion.set('Authorization', `Bearer ${identificador}`);
  }
  const datos = leerSesion(identificador);
  return peticion.set('Cookie', datos.cookie).set(ENCABEZADO_EMPRESA, datos.codigoEmpresa);
}
