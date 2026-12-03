import type pg from 'pg';

export const SALIDA_SIN_HALLAZGOS = 0;
export const SALIDA_ERROR = 1;
export const SALIDA_REQUIERE_REVISION = 2;
export const OPCIONES_SOLO_LECTURA = '-c default_transaction_read_only=on -c row_security=off';
export const TABLA_AUDITADA = 'public.usuarios';
export const ESTADO_SIN_HALLAZGOS = 'sin hallazgos';
export const ESTADO_REQUIERE_REVISION = 'requiere revisión';
export const PREFIJO_CANDIDATO = '+57';
export const NOTA_REVISION =
  'Solo reporta hallazgos (D52, D66). No fusiona, modifica ni elimina cuentas. Ningún teléfono nacional se convierte: +57 es solo un candidato y el país debe confirmarse antes de migrar. Los posibles conflictos, la confirmación de país y los formatos no reconocidos requieren revisión manual; el procedimiento y quién revisa siguen pendientes.';

const SEPARADORES_TELEFONO = /[\s\-.()]/g;
const FORMATO_E164 = /^\+[1-9]\d{1,14}$/;
const FORMATO_NACIONAL_CANDIDATO = /^\d{10}$/;

export type CategoriaTelefono = 'internacional' | 'nacional_candidato_57' | 'formato_no_reconocido';

export type ClasificacionTelefono =
  | { categoria: 'internacional'; e164: string }
  | { categoria: 'nacional_candidato_57'; candidato: string }
  | { categoria: 'formato_no_reconocido' };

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
  categoria?: CategoriaTelefono;
}

export interface GrupoColision {
  clave: string;
  entreEmpresas: boolean;
  empresas: number[];
  usuarios: MiembroGrupo[];
}

export interface CuentaParaRevision {
  empresaId: number;
  usuarioId: number;
  clase: string;
  activo: boolean;
  telefono: string;
  candidato?: string;
}

export interface ResultadoAuditoria {
  estado: string;
  nota: string;
  revisado: { empresas: number; usuarios: number; usuariosConCorreo: number };
  resumen: {
    conflictosConfirmados: number;
    posiblesConflictos: number;
    cuentasPorConfirmarPais: number;
    cuentasConFormatoNoReconocido: number;
  };
  telefonos: {
    clasificacion: Record<CategoriaTelefono, number>;
    conflictosConfirmados: GrupoColision[];
    posiblesConflictos: GrupoColision[];
    coincidenciasConFormatoNoReconocido: GrupoColision[];
    revisionManual: {
      confirmarPais: CuentaParaRevision[];
      formatoNoReconocido: CuentaParaRevision[];
    };
  };
  correos: { conflictosConfirmados: GrupoColision[] };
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

export function clasificarTelefono(telefono: string): ClasificacionTelefono {
  const sinSeparadores = telefono.replace(SEPARADORES_TELEFONO, '');
  if (FORMATO_E164.test(sinSeparadores)) {
    return { categoria: 'internacional', e164: sinSeparadores };
  }
  if (FORMATO_NACIONAL_CANDIDATO.test(sinSeparadores)) {
    return {
      categoria: 'nacional_candidato_57',
      candidato: `${PREFIJO_CANDIDATO}${sinSeparadores}`,
    };
  }
  return { categoria: 'formato_no_reconocido' };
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
  const final = digitos.length >= 4 ? digitos.slice(-2) : '';
  return `${telefono.trim().startsWith('+') ? '+' : ''}***${final}`;
}

export function enmascararCandidato(candidato: string): string {
  return `${PREFIJO_CANDIDATO}${enmascararTelefono(candidato.slice(PREFIJO_CANDIDATO.length))}`;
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
  incluir: (miembros: CuentaActual[]) => boolean,
  enmascararClave: (clave: string) => string,
  miembroDe: (cuenta: CuentaActual) => MiembroGrupo,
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
    if (miembros.length < 2 || !incluir(miembros)) {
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
      clave: enmascararClave(clave),
      entreEmpresas: empresas.length > 1,
      empresas,
      usuarios: miembros.map(miembroDe),
    });
  }
  return resultado;
}

function datosDeCuenta(cuenta: CuentaActual) {
  return {
    empresaId: cuenta.empresaId,
    usuarioId: cuenta.usuarioId,
    clase: cuenta.clase,
    activo: cuenta.activo,
  };
}

function miembroPorTelefono(cuenta: CuentaActual): MiembroGrupo {
  return {
    ...datosDeCuenta(cuenta),
    valor: enmascararTelefono(cuenta.telefono),
    categoria: clasificarTelefono(cuenta.telefono).categoria,
  };
}

function miembroPorCorreo(cuenta: CuentaActual): MiembroGrupo {
  return { ...datosDeCuenta(cuenta), valor: enmascararCorreo(cuenta.correo ?? '') };
}

function contiene(categoria: CategoriaTelefono) {
  return function (miembros: CuentaActual[]): boolean {
    return miembros.some(function (cuenta) {
      return clasificarTelefono(cuenta.telefono).categoria === categoria;
    });
  };
}

function siempre(): boolean {
  return true;
}

export function auditar(cuentas: CuentaActual[]): ResultadoAuditoria {
  const clasificacion: Record<CategoriaTelefono, number> = {
    internacional: 0,
    nacional_candidato_57: 0,
    formato_no_reconocido: 0,
  };
  const confirmarPais: CuentaParaRevision[] = [];
  const formatoNoReconocido: CuentaParaRevision[] = [];
  for (const cuenta of cuentas) {
    const resultado = clasificarTelefono(cuenta.telefono);
    clasificacion[resultado.categoria]++;
    if (resultado.categoria === 'nacional_candidato_57') {
      confirmarPais.push({
        ...datosDeCuenta(cuenta),
        telefono: enmascararTelefono(cuenta.telefono),
        candidato: enmascararCandidato(resultado.candidato),
      });
    } else if (resultado.categoria === 'formato_no_reconocido') {
      formatoNoReconocido.push({
        ...datosDeCuenta(cuenta),
        telefono: enmascararTelefono(cuenta.telefono),
      });
    }
  }
  const conflictosTelefono = agrupar(
    cuentas,
    function (cuenta) {
      const resultado = clasificarTelefono(cuenta.telefono);
      return resultado.categoria === 'internacional' ? resultado.e164 : null;
    },
    siempre,
    enmascararTelefono,
    miembroPorTelefono,
  );
  const posiblesConflictos = agrupar(
    cuentas,
    function (cuenta) {
      const resultado = clasificarTelefono(cuenta.telefono);
      if (resultado.categoria === 'internacional') {
        return resultado.e164;
      }
      return resultado.categoria === 'nacional_candidato_57' ? resultado.candidato : null;
    },
    contiene('nacional_candidato_57'),
    enmascararCandidato,
    miembroPorTelefono,
  );
  const coincidenciasConFormatoNoReconocido = agrupar(
    cuentas,
    function (cuenta) {
      const digitos = digitosDe(cuenta.telefono);
      return digitos === '' ? null : digitos;
    },
    contiene('formato_no_reconocido'),
    enmascararTelefono,
    miembroPorTelefono,
  );
  const conflictosCorreo = agrupar(
    cuentas,
    function (cuenta) {
      return normalizarCorreo(cuenta.correo);
    },
    siempre,
    enmascararCorreo,
    miembroPorCorreo,
  );
  const resumen = {
    conflictosConfirmados: conflictosTelefono.length + conflictosCorreo.length,
    posiblesConflictos: posiblesConflictos.length + coincidenciasConFormatoNoReconocido.length,
    cuentasPorConfirmarPais: confirmarPais.length,
    cuentasConFormatoNoReconocido: formatoNoReconocido.length,
  };
  const hayHallazgos = Object.values(resumen).some(function (cantidad) {
    return cantidad > 0;
  });
  return {
    estado: hayHallazgos ? ESTADO_REQUIERE_REVISION : ESTADO_SIN_HALLAZGOS,
    nota: NOTA_REVISION,
    revisado: {
      empresas: new Set(
        cuentas.map(function (cuenta) {
          return cuenta.empresaId;
        }),
      ).size,
      usuarios: cuentas.length,
      usuariosConCorreo: cuentas.filter(function (cuenta) {
        return normalizarCorreo(cuenta.correo) !== null;
      }).length,
    },
    resumen,
    telefonos: {
      clasificacion,
      conflictosConfirmados: conflictosTelefono,
      posiblesConflictos,
      coincidenciasConFormatoNoReconocido,
      revisionManual: { confirmarPais, formatoNoReconocido },
    },
    correos: { conflictosConfirmados: conflictosCorreo },
  };
}

export function codigoDeSalida(resultado: ResultadoAuditoria): number {
  return resultado.estado === ESTADO_SIN_HALLAZGOS
    ? SALIDA_SIN_HALLAZGOS
    : SALIDA_REQUIERE_REVISION;
}

interface PropiedadesRol {
  superusuario: boolean;
  saltaRls: boolean;
}

interface PermisosTabla {
  lectura: boolean;
  escritura: boolean;
}

export const MENSAJES_AUDITORIA = {
  superusuario:
    'La conexión usa un rol SUPERUSER. La auditoría exige un rol separado NOSUPERUSER con BYPASSRLS y solo lectura (D91).',
  sinBypassRls:
    'El rol de la conexión no tiene BYPASSRLS: RLS podría ocultar cuentas. La auditoría exige un rol NOSUPERUSER con BYPASSRLS (D91).',
  sinTabla: 'La copia no tiene la tabla public.usuarios.',
  sinLectura: 'El rol de la conexión no puede leer public.usuarios.',
  conEscritura:
    'El rol de la conexión tiene permisos distintos de la lectura sobre public.usuarios, o es su propietario. La auditoría exige solo SELECT (D91).',
  sinSoloLectura: 'La transacción no quedó en modo de solo lectura.',
} as const;

export async function verificarConexion(cliente: pg.ClientBase): Promise<void> {
  const rol = await cliente.query<PropiedadesRol>(
    `SELECT rolsuper AS superusuario, rolbypassrls AS "saltaRls"
     FROM pg_roles WHERE rolname = current_user`,
  );
  if (rol.rows.length !== 1 || rol.rows[0].superusuario) {
    throw new ErrorAuditoria(MENSAJES_AUDITORIA.superusuario);
  }
  if (!rol.rows[0].saltaRls) {
    throw new ErrorAuditoria(MENSAJES_AUDITORIA.sinBypassRls);
  }
  const tabla = await cliente.query<{ existe: boolean }>(
    'SELECT to_regclass($1) IS NOT NULL AS existe',
    [TABLA_AUDITADA],
  );
  if (!tabla.rows[0].existe) {
    throw new ErrorAuditoria(MENSAJES_AUDITORIA.sinTabla);
  }
  const permisos = await cliente.query<PermisosTabla>(
    `SELECT has_table_privilege(current_user, c.oid, 'SELECT') AS lectura,
       has_any_column_privilege(current_user, c.oid, 'INSERT')
       OR has_any_column_privilege(current_user, c.oid, 'UPDATE')
       OR has_any_column_privilege(current_user, c.oid, 'REFERENCES')
       OR has_table_privilege(current_user, c.oid, 'DELETE')
       OR has_table_privilege(current_user, c.oid, 'TRUNCATE')
       OR has_table_privilege(current_user, c.oid, 'TRIGGER')
       OR pg_has_role(current_user, c.relowner, 'USAGE') AS escritura
     FROM pg_class c
     WHERE c.oid = to_regclass($1)`,
    [TABLA_AUDITADA],
  );
  if (!permisos.rows[0].lectura) {
    throw new ErrorAuditoria(MENSAJES_AUDITORIA.sinLectura);
  }
  if (permisos.rows[0].escritura) {
    throw new ErrorAuditoria(MENSAJES_AUDITORIA.conEscritura);
  }
  const soloLectura = await cliente.query<{ valor: string }>(
    "SELECT current_setting('transaction_read_only') AS valor",
  );
  if (soloLectura.rows[0].valor !== 'on') {
    throw new ErrorAuditoria(MENSAJES_AUDITORIA.sinSoloLectura);
  }
}

export async function auditarIdentidades(cliente: pg.ClientBase): Promise<LecturaAuditoria> {
  await cliente.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await verificarConexion(cliente);
    const base = await cliente.query<{ nombre: string }>('SELECT current_database() AS nombre');
    const filas = await cliente.query<FilaCuenta>(
      `SELECT empresa_id, id AS usuario_id, clase::text AS clase, activo, telefono, correo
       FROM public.usuarios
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
    return { baseDeDatos: base.rows[0].nombre, resultado: auditar(cuentas) };
  } finally {
    await cliente.query('ROLLBACK');
  }
}
