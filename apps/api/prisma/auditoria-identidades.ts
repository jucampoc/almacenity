import type pg from 'pg';

export const SALIDA_SIN_CONFLICTOS = 0;
export const SALIDA_ERROR = 1;
export const SALIDA_REQUIERE_REVISION = 2;
export const OPCIONES_SOLO_LECTURA = '-c default_transaction_read_only=on';
export const ESTADO_SIN_CONFLICTOS = 'sin conflictos';
export const ESTADO_REQUIERE_REVISION = 'requiere revisión';
export const NOTA_REVISION =
  'Solo reporta hallazgos (D66). No fusiona, modifica ni elimina cuentas; el procedimiento y quién revisa cada conflicto siguen pendientes.';

const SEPARADORES_TELEFONO = /[\s\-.()]/g;
const FORMATO_E164 = /^\+[1-9]\d{1,14}$/;
const SOLO_DIGITOS = /^\d+$/;

export type MotivoNoConvertible = 'sin_prefijo_internacional' | 'formato_no_reconocido';

export type ConversionE164 =
  { convertible: true; e164: string } | { convertible: false; motivo: MotivoNoConvertible };

export interface CuentaActual {
  empresaId: number;
  usuarioId: number;
  clase: string;
  activo: boolean;
  telefono: string;
  correo: string | null;
}

export interface MiembroGrupo {
  empresaId: number;
  usuarioId: number;
  clase: string;
  activo: boolean;
  valor: string;
}

export interface GrupoColision {
  clave: string;
  entreEmpresas: boolean;
  empresas: number[];
  usuarios: MiembroGrupo[];
}

export interface CuentaNoConvertible {
  empresaId: number;
  usuarioId: number;
  clase: string;
  activo: boolean;
  motivo: MotivoNoConvertible;
  telefono: string;
}

export interface ResultadoAuditoria {
  estado: string;
  nota: string;
  revisado: { empresas: number; usuarios: number; usuariosConCorreo: number };
  telefonos: {
    repetidosExactos: GrupoColision[];
    colisionesE164: GrupoColision[];
    noConvertibles: {
      total: number;
      porMotivo: Record<MotivoNoConvertible, number>;
      cuentas: CuentaNoConvertible[];
    };
    coincidenciasPorDigitos: GrupoColision[];
  };
  correos: { repetidos: GrupoColision[] };
}

export interface LecturaAuditoria {
  baseDeDatos: string;
  resultado: ResultadoAuditoria;
}

export class ErrorAuditoria extends Error {}

interface FilaCuenta {
  empresa_id: number;
  usuario_id: number;
  clase: string;
  activo: boolean;
  telefono: string;
  correo: string | null;
}

export function convertirAE164(telefono: string): ConversionE164 {
  const sinSeparadores = telefono.replace(SEPARADORES_TELEFONO, '');
  if (FORMATO_E164.test(sinSeparadores)) {
    return { convertible: true, e164: sinSeparadores };
  }
  if (SOLO_DIGITOS.test(sinSeparadores)) {
    return { convertible: false, motivo: 'sin_prefijo_internacional' };
  }
  return { convertible: false, motivo: 'formato_no_reconocido' };
}

export function digitosDe(telefono: string): string {
  return telefono.replace(/\D/g, '');
}

export function normalizarCorreo(correo: string | null): string | null {
  if (correo === null) {
    return null;
  }
  const normalizado = correo.trim().toLowerCase();
  return normalizado === '' ? null : normalizado;
}

export function enmascararTelefono(telefono: string): string {
  const digitos = digitosDe(telefono);
  return digitos.length >= 4 ? `***${digitos.slice(-2)}` : '***';
}

export function enmascararCorreo(correo: string): string {
  const posicion = correo.lastIndexOf('@');
  if (posicion <= 0 || posicion === correo.length - 1) {
    return '***';
  }
  const local = correo.slice(0, posicion).trim();
  const dominio = correo.slice(posicion + 1).trim();
  const etiquetas = dominio.split('.');
  const terminacion = etiquetas.length > 1 ? `.${etiquetas[etiquetas.length - 1]}` : '';
  return `${local.slice(0, 1)}***@${dominio.slice(0, 1)}***${terminacion}`;
}

function agrupar(
  cuentas: CuentaActual[],
  claveDe: (cuenta: CuentaActual) => string | null,
  valorDe: (cuenta: CuentaActual) => string,
  enmascarar: (valor: string) => string,
  exigirValoresDistintos: boolean,
): GrupoColision[] {
  const grupos = new Map<string, CuentaActual[]>();
  for (const cuenta of cuentas) {
    const clave = claveDe(cuenta);
    if (clave === null) {
      continue;
    }
    grupos.set(clave, [...(grupos.get(clave) ?? []), cuenta]);
  }
  const resultado: GrupoColision[] = [];
  for (const [clave, miembros] of grupos) {
    if (miembros.length < 2) {
      continue;
    }
    const valores = new Set(miembros.map(valorDe));
    if (exigirValoresDistintos && valores.size < 2) {
      continue;
    }
    const empresas = [
      ...new Set(
        miembros.map(function (cuenta) {
          return cuenta.empresaId;
        }),
      ),
    ].sort(function (a, b) {
      return a - b;
    });
    resultado.push({
      clave: enmascarar(clave),
      entreEmpresas: empresas.length > 1,
      empresas,
      usuarios: miembros.map(function (cuenta) {
        return {
          empresaId: cuenta.empresaId,
          usuarioId: cuenta.usuarioId,
          clase: cuenta.clase,
          activo: cuenta.activo,
          valor: enmascarar(valorDe(cuenta)),
        };
      }),
    });
  }
  return resultado;
}

function telefonoDe(cuenta: CuentaActual): string {
  return cuenta.telefono;
}

function correoDe(cuenta: CuentaActual): string {
  return cuenta.correo ?? '';
}

export function auditar(cuentas: CuentaActual[], empresas: number): ResultadoAuditoria {
  const repetidosExactos = agrupar(cuentas, telefonoDe, telefonoDe, enmascararTelefono, false);
  const colisionesE164 = agrupar(
    cuentas,
    function (cuenta) {
      const conversion = convertirAE164(cuenta.telefono);
      return conversion.convertible ? conversion.e164 : null;
    },
    telefonoDe,
    enmascararTelefono,
    true,
  );
  const coincidenciasPorDigitos = agrupar(
    cuentas,
    function (cuenta) {
      if (convertirAE164(cuenta.telefono).convertible) {
        return null;
      }
      const digitos = digitosDe(cuenta.telefono);
      return digitos === '' ? null : digitos;
    },
    telefonoDe,
    enmascararTelefono,
    true,
  );
  const noConvertibles: CuentaNoConvertible[] = [];
  const porMotivo: Record<MotivoNoConvertible, number> = {
    sin_prefijo_internacional: 0,
    formato_no_reconocido: 0,
  };
  for (const cuenta of cuentas) {
    const conversion = convertirAE164(cuenta.telefono);
    if (conversion.convertible) {
      continue;
    }
    porMotivo[conversion.motivo]++;
    noConvertibles.push({
      empresaId: cuenta.empresaId,
      usuarioId: cuenta.usuarioId,
      clase: cuenta.clase,
      activo: cuenta.activo,
      motivo: conversion.motivo,
      telefono: enmascararTelefono(cuenta.telefono),
    });
  }
  const repetidosCorreo = agrupar(
    cuentas,
    function (cuenta) {
      return normalizarCorreo(cuenta.correo);
    },
    correoDe,
    enmascararCorreo,
    false,
  );
  const hayConflictos =
    repetidosExactos.length > 0 ||
    colisionesE164.length > 0 ||
    coincidenciasPorDigitos.length > 0 ||
    noConvertibles.length > 0 ||
    repetidosCorreo.length > 0;
  return {
    estado: hayConflictos ? ESTADO_REQUIERE_REVISION : ESTADO_SIN_CONFLICTOS,
    nota: NOTA_REVISION,
    revisado: {
      empresas,
      usuarios: cuentas.length,
      usuariosConCorreo: cuentas.filter(function (cuenta) {
        return normalizarCorreo(cuenta.correo) !== null;
      }).length,
    },
    telefonos: {
      repetidosExactos,
      colisionesE164,
      noConvertibles: { total: noConvertibles.length, porMotivo, cuentas: noConvertibles },
      coincidenciasPorDigitos,
    },
    correos: { repetidos: repetidosCorreo },
  };
}

export function codigoDeSalida(resultado: ResultadoAuditoria): number {
  return resultado.estado === ESTADO_SIN_CONFLICTOS
    ? SALIDA_SIN_CONFLICTOS
    : SALIDA_REQUIERE_REVISION;
}

export async function auditarIdentidades(cliente: pg.ClientBase): Promise<LecturaAuditoria> {
  await cliente.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const soloLectura = await cliente.query<{ valor: string }>(
      "SELECT current_setting('transaction_read_only') AS valor",
    );
    if (soloLectura.rows[0].valor !== 'on') {
      throw new ErrorAuditoria('La transacción no quedó en modo de solo lectura.');
    }
    const permisos = await cliente.query<{ salta: boolean }>(
      'SELECT rolsuper OR rolbypassrls AS salta FROM pg_roles WHERE rolname = current_user',
    );
    if (!permisos.rows[0]?.salta) {
      throw new ErrorAuditoria(
        'El rol de la conexión no salta RLS: el informe vería solo parte de las cuentas. Usa en la copia un rol con BYPASSRLS.',
      );
    }
    const base = await cliente.query<{ nombre: string }>('SELECT current_database() AS nombre');
    const conteo = await cliente.query<{ empresas: number }>(
      'SELECT count(*)::int AS empresas FROM empresas',
    );
    const filas = await cliente.query<FilaCuenta>(
      `SELECT empresa_id, id AS usuario_id, clase::text AS clase, activo, telefono, correo
       FROM usuarios
       ORDER BY empresa_id, id`,
    );
    const cuentas = filas.rows.map(function (fila): CuentaActual {
      return {
        empresaId: fila.empresa_id,
        usuarioId: fila.usuario_id,
        clase: fila.clase,
        activo: fila.activo,
        telefono: fila.telefono,
        correo: fila.correo,
      };
    });
    return {
      baseDeDatos: base.rows[0].nombre,
      resultado: auditar(cuentas, conteo.rows[0].empresas),
    };
  } finally {
    await cliente.query('ROLLBACK');
  }
}
