export const PRIVILEGIOS_TABLAS_APP = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
export const TABLAS_SOLO_LECTURA_APP = ['empresas'];
export const TABLAS_SIN_ACCESO_APP = [
  '_prisma_migrations',
  'operadores_plataforma',
  'verificaciones_correo_operador',
  'sesiones_operador',
  'factores_totp_operador',
  'codigos_recuperacion_operador',
  'passkeys_operador',
  'desafios_webauthn_operador',
  'cambios_subdominio_empresa',
  'invitaciones_dueno',
  'eventos_estado_empresa',
  'limites_plataforma',
  'codigos_empresa',
  'revisiones_reclamo_operador',
  'aprobaciones_reclamo_operador',
  'revisiones_recuperacion_operador',
  'aprobaciones_recuperacion_operador',
  'dominios_empresa',
  'correcciones_vinculo_operador',
  'aprobaciones_correccion_operador',
  'reenvios_aviso_vinculo',
  'rechazos_reenvio_aviso',
  'rechazos_reenvio_suprimidos',
  'plazos_proveedor_correo',
  'cierres_aviso_vinculo',
  'reanudaciones_cola_correo',
  'rechazos_accion_soporte',
  'rechazos_accion_suprimidos',
  'detecciones_acceso',
  'direcciones_correo_empresa',
  'planes',
  'suscripciones',
  'cobros_suscripcion',
  'saldos_suscripcion',
  'avisos_suscripcion',
  'terminaciones_suscripcion',
  'pruebas_correo_cobros',
];
export const FUNCIONES_APP = [
  'limite_usuarios_alcanzado()',
  'contar_desarrolladores_activos()',
  'empresas_con_avisos_pendientes()',
  'plazo_correo_vigente(text)',
  'cupo_avisos_disponible(text, integer)',
  'registrar_plazo_correo(text, text, double precision)',
  'tomar_aviso_suscripcion(integer[])',
  'resolver_aviso_suscripcion(integer, integer, text, integer)',
  'aviso_suscripcion_panel()',
  'perfil_para_recuperar(integer)',
  'completar_recuperacion_cuenta(integer)',
  'condicion_correo_recuperacion(integer, text)',
  'empresas_con_archivos_por_eliminar()',
  'cambiar_subdominio_propio(integer, text)',
];
export const TABLAS_LECTURA_PLATAFORMA = [
  'empresas',
  'operadores_plataforma',
  'planes',
  'suscripciones',
  'cobros_suscripcion',
  'saldos_suscripcion',
  'avisos_suscripcion',
  'terminaciones_suscripcion',
];
export const FUNCIONES_PLATAFORMA = [
  'consumir_verificacion_correo_operador(text)',
  'crear_sesion_operador(integer, text)',
  'validar_sesion_operador(text)',
  'cerrar_sesion_operador(text)',
  'revocar_sesiones_operador(text)',
  'purgar_sesiones_operador(integer)',
  'estado_mfa_operador(text)',
  'registrar_totp_operador(text, text)',
  'totp_operador(text)',
  'confirmar_totp_operador(text, text, bigint, text[])',
  'verificar_totp_operador(text, text, bigint)',
  'usar_codigo_recuperacion_operador(text, text, text)',
  'regenerar_codigos_recuperacion_operador(text, text[])',
  'crear_desafio_webauthn_operador(text, text, text)',
  'passkeys_operador_sesion(text)',
  'registrar_passkey_operador(text, text, text, text, bytea, bigint, text[], text[])',
  'verificar_passkey_operador(text, text, text, text, bigint)',
  'cambiar_subdominio_empresa(text, integer, text)',
  'crear_empresa(text, text, text, text)',
  'invitar_primer_administrador(text, integer, text, text, text)',
  'cambiar_estado_empresa(text, integer, text, text, integer, text)',
  'consultar_limites_plataforma(text[])',
  'registrar_fallos_limites_plataforma(text[], integer)',
  'borrar_limite_plataforma(text)',
  'purgar_limites_plataforma(integer)',
  'asignar_codigo_empresa(text, integer, text)',
  'inicio_periodo_suscripcion(date, integer)',
  'ancla_suscripcion(integer)',
  'situacion_suscripcion(integer)',
  'periodo_por_cobrar(integer, date)',
  'suspendida_por_impago(integer)',
  'suspender_empresas_por_impago()',
  'cerrar_terminaciones_programadas()',
  'programar_avisos_suscripcion()',
  'registrar_suscripcion_empresa(text, integer, integer, date, numeric)',
  'reemplazar_suscripcion_empresa(text, integer, integer, integer, date, numeric, text)',
  'registrar_cobro_suscripcion(text, integer, integer, date, numeric, date, text, text)',
  'anular_cobro_suscripcion(text, integer, integer, text)',
  'fin_pagado_suscripcion(integer)',
  'terminar_suscripcion_empresa(text, integer, integer, text)',
  'anular_terminacion_suscripcion(text, integer, integer, text)',
  'liquidar_saldo_suscripcion(text, integer, integer, text)',
  'convertir_suspension_manual(text, integer, text, integer, text)',
  'solicitar_prueba_correo(text, text, text)',
  'confirmar_prueba_correo(text, text, text)',
  'prueba_correo_confirmada(text)',
  'registrar_saldo_suscripcion(text, integer, integer, text, numeric, text, text)',
  'anular_saldo_suscripcion(text, integer, integer, text)',
  'reautenticar_totp_operador(text, bigint)',
  'crear_desafio_reautenticacion_operador(text, text)',
  'reautenticar_passkey_operador(text, text, text, bigint)',
  'consultar_reclamos_operador(text, text, integer, integer)',
  'consultar_reclamo_operador(text, integer)',
  'historial_reclamo_operador(text, integer)',
  'revisar_reclamo_operador(text, integer, text, text, integer)',
  'aprobar_reclamo_operador(text, integer, integer, text, text)',
  'consultar_rechazos_telefono_operador(text, integer, integer, integer)',
  'consultar_recuperaciones_operador(text, text, integer, integer)',
  'consultar_recuperacion_operador(text, integer)',
  'revisar_recuperacion_operador(text, integer, text, text)',
  'aprobar_recuperacion_operador(text, integer, text, text, text)',
  'empresas_dominios_operador(text, text, integer, integer)',
  'dominios_empresa_operador(text, integer)',
  'iniciar_dominio_empresa_operador(text, integer, text, text)',
  'dominio_por_verificar_operador(text, integer)',
  'verificar_dominio_empresa_operador(text, integer, text[])',
  'retirar_dominio_empresa_operador(text, integer, text)',
  'cambios_contacto_reclamo_operador(text, integer)',
  'consultar_solicitudes_separacion_operador(text, integer, text, integer, integer)',
  'consultar_correcciones_vinculo_operador(text, integer, integer, integer, text, text, integer, integer)',
  'proponer_separacion_perfil_operador(text, integer, text)',
  'proponer_revinculacion_operador(text, integer, integer, text)',
  'aprobar_correccion_vinculo_operador(text, integer, text, text)',
  'avisos_correccion_operador(text, integer)',
  'avisos_reclamo_operador(text, integer)',
  'avisos_vinculo_operador(text, integer, integer)',
  'reenviar_aviso_operador(text, integer, integer, text)',
  'condiciones_reenvio_aviso_operador(text, integer, integer)',
  'plazos_aviso_operador(text, integer, integer)',
  'revision_avisos_operador(text, integer, integer, text)',
  'avisos_en_revision_operador(text, text, text, integer, integer)',
  'reenviar_aviso_revisado_operador(text, integer, integer, text, text, boolean)',
  'rechazar_reenvio_sin_permiso_operador(text, integer)',
  'preparar_cierre_aviso_operador(text, integer, integer)',
  'cerrar_aviso_incierto_operador(text, integer, integer, text, text)',
  'resoluciones_avisos_operador(text, integer, integer)',
  'colas_correo_operador(text, text)',
  'reanudar_cola_correo_operador(text, text, text)',
  'registrar_rechazo_accion_operador(text, text, text, text, integer, integer)',
  'contar_limite_operacion(text, integer)',
  'contar_limite_versionado(text, integer, text)',
  'registrar_fallos_limites_versionados(text[], integer, text)',
  'claves_limites_en_uso()',
  'metricas_auditoria_soporte(text, integer)',
  'sumar_deteccion_acceso(text, text)',
  'metricas_detecciones_acceso(text, integer)',
  'consumo_almacenamiento_operador(text)',
];
export const PRIVILEGIOS_OPERADORES_ADMIN = {
  operadores_plataforma:
    'SELECT (id, correo, correo_verificado_en, activo, version_credencial, permisos), ' +
    'INSERT (nombre, correo, contrasena_hash, actualizado_en), ' +
    'UPDATE (contrasena_hash, activo, version_credencial, permisos, actualizado_en)',
  verificaciones_correo_operador: 'SELECT, INSERT, UPDATE (revocado_en)',
};
export const TABLAS_OPERADORES_ADMIN = Object.keys(PRIVILEGIOS_OPERADORES_ADMIN);

function nombreSeguro(nombre) {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(nombre)) {
    throw new Error(`Nombre de rol o base no válido: "${nombre}"`);
  }
  return nombre;
}

async function funcionesExistentes(clienteBase, firmas) {
  const { rows } = await clienteBase.query(
    `SELECT firma FROM (
       SELECT p.proname || '(' || pg_catalog.oidvectortypes(p.proargtypes) || ')' AS firma
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
     ) f
     WHERE firma = ANY ($1::text[])`,
    [firmas],
  );
  return rows.map(function (fila) {
    return fila.firma;
  });
}

async function asegurarRol(cliente, rol, atributos) {
  const usuario = nombreSeguro(rol.usuario);
  const existe = await cliente.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [usuario]);
  const verbo = existe.rowCount === 0 ? 'CREATE' : 'ALTER';
  const clave = cliente.escapeLiteral(rol.clave);
  await cliente.query(`${verbo} ROLE ${usuario} WITH LOGIN ${atributos} PASSWORD ${clave}`);
}

async function retirarMembresias(cliente, rol) {
  const usuario = nombreSeguro(rol.usuario);
  const grupos = await cliente.query(
    `SELECT g.rolname AS grupo
     FROM pg_auth_members m
     JOIN pg_roles g ON g.oid = m.roleid
     JOIN pg_roles r ON r.oid = m.member
     WHERE r.rolname = $1`,
    [usuario],
  );
  for (const { grupo } of grupos.rows) {
    await cliente.query(`REVOKE ${cliente.escapeIdentifier(grupo)} FROM ${usuario}`);
  }
}

export async function crearRoles(clienteAdmin, { migraciones, app, plataforma, operadoresAdmin }) {
  await asegurarRol(
    clienteAdmin,
    migraciones,
    'NOSUPERUSER NOCREATEROLE BYPASSRLS NOREPLICATION CREATEDB INHERIT',
  );
  await asegurarRol(
    clienteAdmin,
    app,
    'NOSUPERUSER NOCREATEROLE NOBYPASSRLS NOREPLICATION NOCREATEDB NOINHERIT',
  );
  if (plataforma) {
    await asegurarRol(
      clienteAdmin,
      plataforma,
      'NOSUPERUSER NOCREATEROLE NOBYPASSRLS NOREPLICATION NOCREATEDB NOINHERIT',
    );
    await retirarMembresias(clienteAdmin, plataforma);
  }
  if (operadoresAdmin) {
    await crearRolOperadoresAdmin(clienteAdmin, operadoresAdmin);
  }
}

export async function crearRolOperadoresAdmin(clienteAdmin, operadoresAdmin) {
  await asegurarRol(
    clienteAdmin,
    operadoresAdmin,
    'NOSUPERUSER NOCREATEROLE NOBYPASSRLS NOREPLICATION NOCREATEDB NOINHERIT',
  );
  await retirarMembresias(clienteAdmin, operadoresAdmin);
}

export async function prepararBase(
  clienteBase,
  { base, migraciones, app, plataforma, operadoresAdmin },
) {
  const nombreBase = nombreSeguro(base);
  const migracionesRol = nombreSeguro(migraciones.usuario);
  const appRol = nombreSeguro(app.usuario);
  await clienteBase.query(`ALTER DATABASE ${nombreBase} OWNER TO ${migracionesRol}`);
  await clienteBase.query(`REVOKE ALL ON DATABASE ${nombreBase} FROM PUBLIC`);
  await clienteBase.query(`GRANT CONNECT ON DATABASE ${nombreBase} TO ${appRol}`);
  await clienteBase.query(`ALTER SCHEMA public OWNER TO ${migracionesRol}`);
  await clienteBase.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await clienteBase.query(`GRANT USAGE ON SCHEMA public TO ${appRol}`);
  await clienteBase.query(`
    DO $$
    DECLARE
      objeto record;
    BEGIN
      FOR objeto IN
        SELECT c.relname AS nombre, c.relkind AS tipo
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      LOOP
        EXECUTE format('ALTER TABLE public.%I OWNER TO ${migracionesRol}', objeto.nombre);
      END LOOP;
      FOR objeto IN
        SELECT c.relname AS nombre
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_depend d ON d.objid = c.oid AND d.deptype IN ('a', 'i')
        WHERE n.nspname = 'public' AND c.relkind = 'S' AND d.objid IS NULL
      LOOP
        EXECUTE format('ALTER SEQUENCE public.%I OWNER TO ${migracionesRol}', objeto.nombre);
      END LOOP;
      FOR objeto IN
        SELECT t.typname AS nombre
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd', 'c')
          AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.reltype = t.oid)
      LOOP
        EXECUTE format('ALTER TYPE public.%I OWNER TO ${migracionesRol}', objeto.nombre);
      END LOOP;
      FOR objeto IN
        SELECT p.oid::regprocedure::text AS nombre
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
      LOOP
        EXECUTE format('ALTER ROUTINE %s OWNER TO ${migracionesRol}', objeto.nombre);
      END LOOP;
    END
    $$`);
  await clienteBase.query(
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${migracionesRol} IN SCHEMA public
     GRANT ${PRIVILEGIOS_TABLAS_APP.join(', ')} ON TABLES TO ${appRol}`,
  );
  await clienteBase.query(
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${migracionesRol} IN SCHEMA public
     GRANT USAGE, SELECT ON SEQUENCES TO ${appRol}`,
  );
  await ajustarPrivilegiosApp(clienteBase, { app });
  await ajustarPrivilegiosPlataforma(clienteBase, { base, plataforma });
  await ajustarPrivilegiosOperadoresAdmin(clienteBase, { base, operadoresAdmin });
}

export async function ajustarPrivilegiosApp(clienteBase, { app }) {
  const appRol = nombreSeguro(app.usuario);
  await clienteBase.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${appRol}`);
  await clienteBase.query(
    `GRANT ${PRIVILEGIOS_TABLAS_APP.join(', ')} ON ALL TABLES IN SCHEMA public TO ${appRol}`,
  );
  await clienteBase.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${appRol}`);
  await clienteBase.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${appRol}`);
  const existentes = await clienteBase.query(
    `SELECT tablename AS nombre FROM pg_tables
     WHERE schemaname = 'public' AND tablename = ANY ($1::text[])`,
    [[...TABLAS_SOLO_LECTURA_APP, ...TABLAS_SIN_ACCESO_APP]],
  );
  for (const { nombre } of existentes.rows) {
    const tabla = clienteBase.escapeIdentifier(nombre);
    await clienteBase.query(`REVOKE ALL ON public.${tabla} FROM ${appRol}`);
    if (TABLAS_SOLO_LECTURA_APP.includes(nombre)) {
      await clienteBase.query(`GRANT SELECT ON public.${tabla} TO ${appRol}`);
    }
  }
  const secuenciasSinAcceso = await clienteBase.query(
    `SELECT s.relname AS nombre
     FROM pg_class s
     JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a', 'i')
     JOIN pg_class t ON t.oid = d.refobjid
     WHERE s.relkind = 'S' AND s.relnamespace = 'public'::regnamespace
       AND t.relnamespace = 'public'::regnamespace AND t.relname = ANY ($1::text[])`,
    [TABLAS_SIN_ACCESO_APP],
  );
  for (const { nombre } of secuenciasSinAcceso.rows) {
    const secuencia = clienteBase.escapeIdentifier(nombre);
    await clienteBase.query(`REVOKE ALL ON SEQUENCE public.${secuencia} FROM ${appRol}`);
  }
  for (const firma of await funcionesExistentes(clienteBase, FUNCIONES_APP)) {
    await clienteBase.query(`GRANT EXECUTE ON FUNCTION public.${firma} TO ${appRol}`);
  }
}

export async function ajustarPrivilegiosPlataforma(clienteBase, { base, plataforma }) {
  if (!plataforma) {
    return;
  }
  const nombreBase = nombreSeguro(base);
  const plataformaRol = nombreSeguro(plataforma.usuario);
  await clienteBase.query(`REVOKE ALL ON DATABASE ${nombreBase} FROM ${plataformaRol}`);
  await clienteBase.query(`GRANT CONNECT ON DATABASE ${nombreBase} TO ${plataformaRol}`);
  await clienteBase.query(`REVOKE ALL ON SCHEMA public FROM ${plataformaRol}`);
  await clienteBase.query(`GRANT USAGE ON SCHEMA public TO ${plataformaRol}`);
  await clienteBase.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${plataformaRol}`);
  await clienteBase.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${plataformaRol}`);
  await clienteBase.query(`REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM ${plataformaRol}`);
  const existentes = await clienteBase.query(
    `SELECT tablename AS nombre FROM pg_tables
     WHERE schemaname = 'public' AND tablename = ANY ($1::text[])`,
    [TABLAS_LECTURA_PLATAFORMA],
  );
  for (const { nombre } of existentes.rows) {
    const tabla = clienteBase.escapeIdentifier(nombre);
    await clienteBase.query(`GRANT SELECT ON public.${tabla} TO ${plataformaRol}`);
  }
  for (const firma of await funcionesExistentes(clienteBase, FUNCIONES_PLATAFORMA)) {
    await clienteBase.query(`GRANT EXECUTE ON FUNCTION public.${firma} TO ${plataformaRol}`);
  }
}

export async function ajustarPrivilegiosOperadoresAdmin(clienteBase, { base, operadoresAdmin }) {
  if (!operadoresAdmin) {
    return;
  }
  const nombreBase = nombreSeguro(base);
  const operadoresRol = nombreSeguro(operadoresAdmin.usuario);
  await clienteBase.query(`REVOKE ALL ON DATABASE ${nombreBase} FROM ${operadoresRol}`);
  await clienteBase.query(`GRANT CONNECT ON DATABASE ${nombreBase} TO ${operadoresRol}`);
  await clienteBase.query(`REVOKE ALL ON SCHEMA public FROM ${operadoresRol}`);
  await clienteBase.query(`GRANT USAGE ON SCHEMA public TO ${operadoresRol}`);
  await clienteBase.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${operadoresRol}`);
  await clienteBase.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${operadoresRol}`);
  await clienteBase.query(`REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM ${operadoresRol}`);
  const existentes = await clienteBase.query(
    `SELECT tablename AS nombre FROM pg_tables
     WHERE schemaname = 'public' AND tablename = ANY ($1::text[])`,
    [TABLAS_OPERADORES_ADMIN],
  );
  for (const { nombre } of existentes.rows) {
    const tabla = clienteBase.escapeIdentifier(nombre);
    await clienteBase.query(
      `GRANT ${PRIVILEGIOS_OPERADORES_ADMIN[nombre]} ON public.${tabla} TO ${operadoresRol}`,
    );
  }
  const secuencias = await clienteBase.query(
    `SELECT s.relname AS nombre
     FROM pg_class s
     JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a', 'i')
     JOIN pg_class t ON t.oid = d.refobjid
     WHERE s.relkind = 'S' AND s.relnamespace = 'public'::regnamespace
       AND t.relnamespace = 'public'::regnamespace AND t.relname = ANY ($1::text[])`,
    [TABLAS_OPERADORES_ADMIN],
  );
  for (const { nombre } of secuencias.rows) {
    const secuencia = clienteBase.escapeIdentifier(nombre);
    await clienteBase.query(`GRANT USAGE ON SEQUENCE public.${secuencia} TO ${operadoresRol}`);
  }
}

export function credencialesDe(url) {
  const direccion = new URL(url);
  return {
    usuario: decodeURIComponent(direccion.username),
    clave: decodeURIComponent(direccion.password),
    base: decodeURIComponent(direccion.pathname.slice(1)),
    servidor: `${direccion.hostname}:${direccion.port || '5432'}`,
  };
}

export function urlConCredenciales(url, { usuario, clave }) {
  const direccion = new URL(url);
  direccion.username = encodeURIComponent(usuario);
  direccion.password = encodeURIComponent(clave);
  return direccion.toString();
}
