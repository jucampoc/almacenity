import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import pg, { type DatabaseError, type Pool, type PoolClient } from 'pg';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';
import { poolPropietario } from './propietario';

const PRIVILEGIO_INSUFICIENTE = '42501';
const TABLAS_APP = [
  'usuarios',
  'usuario_permisos_historial',
  'suscripciones_push',
  'clientes',
  'clientes_estado_historial',
  'enlaces_cuenta',
  'sesiones_cuenta',
  'mfa_totp_cuenta',
  'mfa_passkeys_cuenta',
  'mfa_codigos_recuperacion_cuenta',
  'mfa_desafios_cuenta',
  'mfa_ingresos_cuenta',
  'vinculos_google_cuenta',
  'intentos_google_cuenta',
  'aceptaciones_cuenta',
  'correos_recuperacion_cuenta',
  'correos_recuperacion_historial',
  'solicitudes_invitacion',
  'paginas_bienvenida',
  'catalogos_mayoristas',
  'categorias',
  'cuartos',
  'ubicaciones',
  'productos',
  'variantes',
  'producto_fotos',
  'precios',
  'movimientos_inventario',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'factura_cuotas',
  'pagos',
  'cuadres_efectivo',
  'excepciones_pago',
  'excepciones_pago_eventos',
  'reembolsos_pago',
  'devoluciones',
  'devolucion_fotos',
];

const MENSAJE_SIN_PLATAFORMA =
  'Las pruebas e2e necesitan DATABASE_URL_PLATAFORMA con el rol de plataforma de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
const MENSAJE_SIN_OPERADORES_ADMIN =
  'Las pruebas e2e necesitan DATABASE_URL_OPERADORES_ADMIN con el rol de aprovisionamiento de operadores de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
const HASH_OPERADOR = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWRlLXBydWViYQ$aGFzaC1kZS1wcnVlYmE';
const TABLAS_NEGOCIO_PLATAFORMA = [
  'usuarios',
  'usuario_permisos_historial',
  'suscripciones_push',
  'roles',
  'rol_permisos',
  'roles_historial',
  'clientes',
  'productos',
  'pedidos',
  'facturas',
  'pagos',
];

const COLUMNAS_LECTURA_OPERADORES = [
  'id',
  'correo',
  'correo_verificado_en',
  'activo',
  'version_credencial',
  'permisos',
];
const COLUMNAS_ALTA_OPERADORES = ['nombre', 'correo', 'contrasena_hash', 'actualizado_en'];
const COLUMNAS_ACTUALIZABLES_OPERADORES = [
  'contrasena_hash',
  'activo',
  'version_credencial',
  'permisos',
  'actualizado_en',
];

interface Privilegio {
  tipo: string;
  objeto: string;
  rol: string;
  privilegio: string;
}

interface Atributos {
  rol: string;
  superusuario: boolean;
  ignoraRls: boolean;
  creaRoles: boolean;
  creaBases: boolean;
  replica: boolean;
}

function ordenarPrivilegios(privilegios: Privilegio[]): Privilegio[] {
  function clave(fila: Privilegio): string {
    return [fila.rol, fila.tipo, fila.objeto, fila.privilegio].join('\u0000');
  }
  return [...privilegios].sort(function (a, b) {
    return clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0;
  });
}

async function conCliente<T>(pool: Pool, operacion: (cliente: PoolClient) => Promise<T>) {
  const cliente = await pool.connect();
  try {
    return await operacion(cliente);
  } finally {
    cliente.release();
  }
}

async function atributos(cliente: PoolClient): Promise<Atributos> {
  const { rows } = await cliente.query<Atributos>(
    `SELECT rolname AS "rol", rolsuper AS "superusuario", rolbypassrls AS "ignoraRls",
            rolcreaterole AS "creaRoles", rolcreatedb AS "creaBases", rolreplication AS "replica"
     FROM pg_roles WHERE rolname = current_user`,
  );
  return rows[0];
}

async function fallaPorPrivilegio(cliente: PoolClient, sentencia: string): Promise<DatabaseError> {
  await cliente.query('BEGIN');
  try {
    await cliente.query(sentencia);
  } catch (error) {
    return error as DatabaseError;
  } finally {
    await cliente.query('ROLLBACK');
  }
  throw new Error(`La sentencia debía fallar: ${sentencia}`);
}

function baseDe(url: string): string {
  const direccion = new URL(url);
  return `${direccion.hostname}:${direccion.port || '5432'}${direccion.pathname}`;
}

function crearPoolDe(url: string | undefined, mensaje: string): Pool {
  const urlApp = process.env.DATABASE_URL;
  if (!url || !urlApp || baseDe(url) !== baseDe(urlApp)) {
    throw new Error(mensaje);
  }
  return new pg.Pool({ connectionString: url, max: 1 });
}

async function privilegiosDe(roles: string[]): Promise<Privilegio[]> {
  return conCliente(poolPropietario(), async function (cliente) {
    const { rows } = await cliente.query<Privilegio>(
      `WITH concedidos AS (
         SELECT 'tabla' AS tipo, c.relname::text AS objeto, a.grantee, a.privilege_type
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         CROSS JOIN LATERAL aclexplode(c.relacl) a
         WHERE n.nspname = 'public'
         UNION ALL
         SELECT 'columna', c.relname::text || '.' || t.attname::text, a.grantee, a.privilege_type
         FROM pg_attribute t
         JOIN pg_class c ON c.oid = t.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
         CROSS JOIN LATERAL aclexplode(t.attacl) a
         WHERE n.nspname = 'public' AND t.attnum > 0 AND NOT t.attisdropped
         UNION ALL
         SELECT 'esquema', n.nspname::text, a.grantee, a.privilege_type
         FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a
         WHERE n.nspname = 'public'
         UNION ALL
         SELECT 'base', d.datname::text, a.grantee, a.privilege_type
         FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a
         WHERE d.datname = current_database()
         UNION ALL
         SELECT 'rutina', p.oid::regprocedure::text, a.grantee, a.privilege_type
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         CROSS JOIN LATERAL aclexplode(p.proacl) a
         WHERE n.nspname = 'public'
         UNION ALL
         SELECT 'omision-' || d.defaclobjtype::text, pg_get_userbyid(d.defaclrole)::text, a.grantee, a.privilege_type
         FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
         UNION ALL
         SELECT 'miembro', g.rolname::text, m.member, 'MEMBER'
         FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid
       )
       SELECT c.tipo, c.objeto, r.rolname AS rol, c.privilege_type AS privilegio
       FROM concedidos c JOIN pg_roles r ON r.oid = c.grantee
       WHERE r.rolname = ANY ($1::text[])
       ORDER BY 3, 1, 2, 4`,
      [roles],
    );
    return rows;
  });
}

function reaplicarPrivilegios(veces: number) {
  const resultado = spawnSync(
    process.execPath,
    [resolve(__dirname, 'reaplicar-privilegios.mjs'), String(veces)],
    { env: process.env, encoding: 'utf8' },
  );
  if (resultado.status !== 0) {
    throw new Error(`No se pudieron reaplicar los privilegios: ${resultado.stderr}`);
  }
}

describe('Privilegios de los roles de base de datos (e2e)', function () {
  let app: NestExpressApplication;
  let poolApp: Pool;
  let rolApp: string;
  let rolMigraciones: string;
  let poolPlataforma: Pool;
  let rolPlataforma: string;
  let poolOperadoresAdmin: Pool;
  let rolOperadoresAdmin: string;

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    poolApp = app.get(PrismaService).pool;
    rolApp = (await conCliente(poolApp, atributos)).rol;
    rolMigraciones = (await conCliente(poolPropietario(), atributos)).rol;
    poolPlataforma = crearPoolDe(process.env.DATABASE_URL_PLATAFORMA, MENSAJE_SIN_PLATAFORMA);
    rolPlataforma = (await conCliente(poolPlataforma, atributos)).rol;
    poolOperadoresAdmin = crearPoolDe(
      process.env.DATABASE_URL_OPERADORES_ADMIN,
      MENSAJE_SIN_OPERADORES_ADMIN,
    );
    rolOperadoresAdmin = (await conCliente(poolOperadoresAdmin, atributos)).rol;
  });

  afterAll(async function () {
    await poolOperadoresAdmin.end();
    await poolPlataforma.end();
    await app.close();
  });

  it('la api se conecta con un rol sin superusuario, BYPASSRLS, CREATEROLE, CREATEDB ni replicación', async function () {
    const propios = await conCliente(poolApp, atributos);

    expect(propios).toEqual({
      rol: rolApp,
      superusuario: false,
      ignoraRls: false,
      creaRoles: false,
      creaBases: false,
      replica: false,
    });
    expect(rolApp).not.toBe(rolMigraciones);
  });

  it('el rol de la api no es dueño de la base, del esquema ni de ningún objeto, ni miembro del rol de migraciones', async function () {
    const [fila] = await conCliente(poolApp, async function (cliente) {
      const { rows } = await cliente.query<{
        objetos: number;
        tipos: number;
        funciones: number;
        esquemas: number;
        base: boolean;
        miembro: boolean;
      }>(
        `SELECT
           (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS "objetos",
           (SELECT count(*)::int FROM pg_type WHERE typowner = r.oid) AS "tipos",
           (SELECT count(*)::int FROM pg_proc WHERE proowner = r.oid) AS "funciones",
           (SELECT count(*)::int FROM pg_namespace WHERE nspowner = r.oid) AS "esquemas",
           (SELECT datdba = r.oid FROM pg_database WHERE datname = current_database()) AS "base",
           pg_has_role(r.oid, $1, 'MEMBER') AS "miembro"
         FROM pg_roles r WHERE r.rolname = current_user`,
        [rolMigraciones],
      );
      return rows;
    });

    expect(fila).toEqual({
      objetos: 0,
      tipos: 0,
      funciones: 0,
      esquemas: 0,
      base: false,
      miembro: false,
    });
  });

  it('el rol de la api solo lee y escribe filas: sin CREATE en el esquema, TRUNCATE, REFERENCES ni TRIGGER', async function () {
    const privilegios = await conCliente(poolApp, async function (cliente) {
      const { rows } = await cliente.query<{
        tabla: string;
        seleccionar: boolean;
        insertar: boolean;
        actualizar: boolean;
        borrar: boolean;
        vaciar: boolean;
        referenciar: boolean;
        disparar: boolean;
      }>(
        `SELECT t AS "tabla",
                has_table_privilege(current_user, t, 'SELECT') AS "seleccionar",
                has_table_privilege(current_user, t, 'INSERT') AS "insertar",
                has_table_privilege(current_user, t, 'UPDATE') AS "actualizar",
                has_table_privilege(current_user, t, 'DELETE') AS "borrar",
                has_table_privilege(current_user, t, 'TRUNCATE') AS "vaciar",
                has_table_privilege(current_user, t, 'REFERENCES') AS "referenciar",
                has_table_privilege(current_user, t, 'TRIGGER') AS "disparar"
         FROM unnest($1::text[]) AS t`,
        [
          [
            ...TABLAS_APP,
            'empresas',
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
            'revisiones_recuperacion_operador',
            'aprobaciones_recuperacion_operador',
            'dominios_empresa',
          ],
        ],
      );
      const esquema = await cliente.query<{ uso: boolean; crear: boolean }>(
        `SELECT has_schema_privilege('public', 'USAGE') AS "uso",
                has_schema_privilege('public', 'CREATE') AS "crear"`,
      );
      const secuencias = await cliente.query<{ sinUso: number; conUpdate: number }>(
        `SELECT count(*) FILTER (WHERE NOT has_sequence_privilege(c.oid, 'USAGE'))::int AS "sinUso",
                count(*) FILTER (WHERE has_sequence_privilege(c.oid, 'UPDATE'))::int AS "conUpdate"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'S'
           AND c.relname NOT IN ('operadores_plataforma_id_seq', 'verificaciones_correo_operador_id_seq',
                                 'sesiones_operador_id_seq', 'factores_totp_operador_id_seq',
                                 'codigos_recuperacion_operador_id_seq', 'passkeys_operador_id_seq',
                                 'desafios_webauthn_operador_id_seq',
                                 'cambios_subdominio_empresa_id_seq',
                                 'invitaciones_dueno_id_seq', 'eventos_estado_empresa_id_seq',
                                 'revisiones_reclamo_operador_id_seq',
                                 'aprobaciones_reclamo_operador_id_seq',
                                 'correcciones_vinculo_operador_id_seq',
                                 'aprobaciones_correccion_operador_id_seq', 'reenvios_aviso_vinculo_id_seq',
                                 'rechazos_reenvio_aviso_id_seq', 'cierres_aviso_vinculo_id_seq',
                                 'rechazos_accion_soporte_id_seq', 'planes_id_seq',
                                 'suscripciones_id_seq', 'cobros_suscripcion_id_seq',
                                 'saldos_suscripcion_id_seq', 'avisos_suscripcion_id_seq',
                                 'terminaciones_suscripcion_id_seq', 'pruebas_correo_cobros_id_seq',
                                 'revisiones_recuperacion_operador_id_seq',
                                 'aprobaciones_recuperacion_operador_id_seq',
                                 'dominios_empresa_id_seq')`,
      );
      const secuenciaOperadores = await cliente.query<{
        secuencia: string;
        uso: boolean;
        leer: boolean;
        actualizar: boolean;
      }>(
        `SELECT s AS "secuencia",
                has_sequence_privilege(s, 'USAGE') AS "uso",
                has_sequence_privilege(s, 'SELECT') AS "leer",
                has_sequence_privilege(s, 'UPDATE') AS "actualizar"
         FROM unnest(ARRAY['operadores_plataforma_id_seq', 'verificaciones_correo_operador_id_seq',
                           'sesiones_operador_id_seq', 'factores_totp_operador_id_seq',
                           'codigos_recuperacion_operador_id_seq', 'passkeys_operador_id_seq',
                           'desafios_webauthn_operador_id_seq',
                           'cambios_subdominio_empresa_id_seq',
                           'invitaciones_dueno_id_seq', 'eventos_estado_empresa_id_seq',
                           'revisiones_reclamo_operador_id_seq',
                           'aprobaciones_reclamo_operador_id_seq',
                           'correcciones_vinculo_operador_id_seq',
                           'aprobaciones_correccion_operador_id_seq', 'reenvios_aviso_vinculo_id_seq',
                           'rechazos_reenvio_aviso_id_seq', 'cierres_aviso_vinculo_id_seq',
                           'rechazos_accion_soporte_id_seq', 'planes_id_seq',
                           'suscripciones_id_seq', 'cobros_suscripcion_id_seq',
                           'saldos_suscripcion_id_seq', 'avisos_suscripcion_id_seq',
                           'terminaciones_suscripcion_id_seq', 'pruebas_correo_cobros_id_seq',
                           'revisiones_recuperacion_operador_id_seq',
                           'aprobaciones_recuperacion_operador_id_seq',
                           'dominios_empresa_id_seq']) AS s`,
      );
      const columnas = await cliente.query<{ total: number }>(
        `SELECT count(*)::int AS "total"
         FROM pg_attribute t
         WHERE t.attrelid IN ('verificaciones_correo_operador'::regclass, 'sesiones_operador'::regclass,
                              'factores_totp_operador'::regclass, 'codigos_recuperacion_operador'::regclass,
                              'passkeys_operador'::regclass, 'desafios_webauthn_operador'::regclass,
                              'cambios_subdominio_empresa'::regclass,
                              'invitaciones_dueno'::regclass, 'eventos_estado_empresa'::regclass,
                              'limites_plataforma'::regclass, 'codigos_empresa'::regclass,
                              'revisiones_reclamo_operador'::regclass,
                              'aprobaciones_reclamo_operador'::regclass,
                              'correcciones_vinculo_operador'::regclass,
                              'aprobaciones_correccion_operador'::regclass, 'reenvios_aviso_vinculo'::regclass,
                              'rechazos_reenvio_aviso'::regclass,
                              'rechazos_reenvio_suprimidos'::regclass,
                              'plazos_proveedor_correo'::regclass,
                              'cierres_aviso_vinculo'::regclass,
                              'reanudaciones_cola_correo'::regclass,
                              'rechazos_accion_soporte'::regclass,
                              'rechazos_accion_suprimidos'::regclass,
                              'detecciones_acceso'::regclass,
                              'direcciones_correo_empresa'::regclass,
                              'planes'::regclass, 'suscripciones'::regclass,
                              'cobros_suscripcion'::regclass,
                              'saldos_suscripcion'::regclass, 'avisos_suscripcion'::regclass,
                              'terminaciones_suscripcion'::regclass,
                              'pruebas_correo_cobros'::regclass,
                              'revisiones_recuperacion_operador'::regclass,
                              'aprobaciones_recuperacion_operador'::regclass,
                              'dominios_empresa'::regclass)
           AND t.attnum > 0
           AND (has_column_privilege(t.attrelid, t.attnum, 'SELECT')
             OR has_column_privilege(t.attrelid, t.attnum, 'INSERT')
             OR has_column_privilege(t.attrelid, t.attnum, 'UPDATE'))`,
      );
      return {
        tablas: rows,
        esquema: esquema.rows[0],
        secuencias: secuencias.rows[0],
        secuenciaOperadores: secuenciaOperadores.rows,
        columnasTokens: columnas.rows[0].total,
      };
    });

    const lecturaEscritura = {
      seleccionar: true,
      insertar: true,
      actualizar: true,
      borrar: true,
      vaciar: false,
      referenciar: false,
      disparar: false,
    };
    expect(privilegios.tablas).toEqual([
      ...TABLAS_APP.map(function (tabla) {
        return { tabla, ...lecturaEscritura };
      }),
      {
        tabla: 'empresas',
        ...lecturaEscritura,
        insertar: false,
        actualizar: false,
        borrar: false,
      },
      {
        tabla: '_prisma_migrations',
        seleccionar: false,
        insertar: false,
        actualizar: false,
        borrar: false,
        vaciar: false,
        referenciar: false,
        disparar: false,
      },
      ...[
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
        'revisiones_recuperacion_operador',
        'aprobaciones_recuperacion_operador',
        'dominios_empresa',
      ].map(function (tabla) {
        return {
          tabla,
          seleccionar: false,
          insertar: false,
          actualizar: false,
          borrar: false,
          vaciar: false,
          referenciar: false,
          disparar: false,
        };
      }),
    ]);
    expect(privilegios.esquema).toEqual({ uso: true, crear: false });
    expect(privilegios.secuencias).toEqual({ sinUso: 0, conUpdate: 0 });
    expect(privilegios.secuenciaOperadores).toEqual([
      { secuencia: 'operadores_plataforma_id_seq', uso: false, leer: false, actualizar: false },
      {
        secuencia: 'verificaciones_correo_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      { secuencia: 'sesiones_operador_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'factores_totp_operador_id_seq', uso: false, leer: false, actualizar: false },
      {
        secuencia: 'codigos_recuperacion_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      { secuencia: 'passkeys_operador_id_seq', uso: false, leer: false, actualizar: false },
      {
        secuencia: 'desafios_webauthn_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      {
        secuencia: 'cambios_subdominio_empresa_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      { secuencia: 'invitaciones_dueno_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'eventos_estado_empresa_id_seq', uso: false, leer: false, actualizar: false },
      {
        secuencia: 'revisiones_reclamo_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      {
        secuencia: 'aprobaciones_reclamo_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      {
        secuencia: 'correcciones_vinculo_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      {
        secuencia: 'aprobaciones_correccion_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      {
        secuencia: 'reenvios_aviso_vinculo_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      { secuencia: 'rechazos_reenvio_aviso_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'cierres_aviso_vinculo_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'rechazos_accion_soporte_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'planes_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'suscripciones_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'cobros_suscripcion_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'saldos_suscripcion_id_seq', uso: false, leer: false, actualizar: false },
      { secuencia: 'avisos_suscripcion_id_seq', uso: false, leer: false, actualizar: false },
      {
        secuencia: 'terminaciones_suscripcion_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      { secuencia: 'pruebas_correo_cobros_id_seq', uso: false, leer: false, actualizar: false },
      {
        secuencia: 'revisiones_recuperacion_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      {
        secuencia: 'aprobaciones_recuperacion_operador_id_seq',
        uso: false,
        leer: false,
        actualizar: false,
      },
      { secuencia: 'dominios_empresa_id_seq', uso: false, leer: false, actualizar: false },
    ]);
    expect(privilegios.columnasTokens).toBe(0);
  });

  it.each([
    ['crear una tabla', 'CREATE TABLE prueba_privilegios (id int)'],
    ['agregar una columna', 'ALTER TABLE productos ADD COLUMN prueba int'],
    ['quitar una restricción', 'ALTER TABLE productos DROP CONSTRAINT productos_codigo_key'],
    ['crear un índice', 'CREATE INDEX prueba_privilegios ON productos (nombre)'],
    ['borrar una tabla', 'DROP TABLE devolucion_fotos'],
    [
      'desactivar un trigger',
      'ALTER TABLE reembolsos_pago DISABLE TRIGGER reembolsos_pago_inmutables',
    ],
    ['activar RLS', 'ALTER TABLE productos ENABLE ROW LEVEL SECURITY'],
    ['vaciar una tabla', 'TRUNCATE devolucion_fotos'],
    [
      'crear una función',
      'CREATE FUNCTION prueba_privilegios() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql',
    ],
    ['cambiar el propietario', 'ALTER TABLE productos OWNER TO CURRENT_USER'],
    ['crear una empresa', "INSERT INTO empresas (nombre, identificador) VALUES ('Otra', 'otra')"],
    ['leer el historial de migraciones', 'SELECT * FROM _prisma_migrations'],
    ['leer operadores de plataforma', 'SELECT * FROM operadores_plataforma'],
    [
      'crear operadores de plataforma',
      "INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en) VALUES ('Operador', 'operador@prueba.co', '$argon2id$v=19$m=19456,t=2,p=1$x$y', now())",
    ],
    ['actualizar operadores de plataforma', "UPDATE operadores_plataforma SET nombre = 'Otro'"],
    ['borrar operadores de plataforma', 'DELETE FROM operadores_plataforma'],
    ['usar la secuencia de operadores', "SELECT nextval('operadores_plataforma_id_seq')"],
    ['leer tokens de verificación', 'SELECT * FROM verificaciones_correo_operador'],
    [
      'crear tokens de verificación',
      "INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en) VALUES (1, repeat('a', 64), now() + interval '1 day')",
    ],
    [
      'revocar tokens de verificación',
      'UPDATE verificaciones_correo_operador SET revocado_en = now()',
    ],
    ['borrar tokens de verificación', 'DELETE FROM verificaciones_correo_operador'],
    ['usar la secuencia de tokens', "SELECT nextval('verificaciones_correo_operador_id_seq')"],
    ['leer sesiones de operadores', 'SELECT * FROM sesiones_operador'],
    [
      'crear sesiones de operadores',
      "INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en) VALUES (1, repeat('a', 64), 1, now() + interval '12 hours')",
    ],
    [
      'actualizar sesiones de operadores',
      'UPDATE sesiones_operador SET ultima_actividad_en = now()',
    ],
    [
      'cerrar sesiones de operadores',
      "UPDATE sesiones_operador SET cerrada_en = now(), motivo_cierre = 'cierre'",
    ],
    ['borrar sesiones de operadores', 'DELETE FROM sesiones_operador'],
    ['vaciar sesiones de operadores', 'TRUNCATE sesiones_operador'],
    ['usar la secuencia de sesiones', "SELECT nextval('sesiones_operador_id_seq')"],
    ['leer la secuencia de sesiones', 'SELECT last_value FROM sesiones_operador_id_seq'],
  ])('el rol de la api no puede %s', async function (_caso, sentencia) {
    const error = await conCliente(poolApp, function (cliente) {
      return fallaPorPrivilegio(cliente, sentencia);
    });

    expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  it('el rol de la api no puede adoptar el rol de migraciones', async function () {
    const error = await conCliente(poolApp, function (cliente) {
      return fallaPorPrivilegio(cliente, `SET ROLE ${rolMigraciones}`);
    });

    expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  it('el rol de la api hace las operaciones normales: insertar con secuencia, actualizar, leer, borrar y bloquear', async function () {
    const resultado = await conCliente(poolApp, async function (cliente) {
      await cliente.query('BEGIN');
      try {
        await cliente.query("SELECT set_config('app.empresa_id', '1', true)");
        const creada = await cliente.query<{ id: number }>(
          `INSERT INTO categorias (empresa_id, nombre, actualizado_en)
           VALUES (1, 'Categoría de privilegios', now())
           RETURNING id`,
        );
        const id = creada.rows[0].id;
        await cliente.query(`UPDATE categorias SET nombre = 'Renombrada' WHERE id = $1`, [id]);
        const leida = await cliente.query<{ nombre: string }>(
          'SELECT nombre FROM categorias WHERE id = $1 FOR UPDATE',
          [id],
        );
        await cliente.query('SELECT pg_advisory_xact_lock(7302, 1)');
        const borradas = await cliente.query('DELETE FROM categorias WHERE id = $1', [id]);
        return { nombre: leida.rows[0].nombre, borradas: borradas.rowCount };
      } finally {
        await cliente.query('ROLLBACK');
      }
    });

    expect(resultado).toEqual({ nombre: 'Renombrada', borradas: 1 });
  });

  it('las migraciones corren con un rol propietario de las tablas, sin superusuario y con BYPASSRLS para la fase 11', async function () {
    const resultado = await conCliente(poolPropietario(), async function (cliente) {
      const propios = await atributos(cliente);
      const { rows } = await cliente.query<{ ajenas: number; total: number }>(
        `SELECT count(*) FILTER (WHERE pg_get_userbyid(c.relowner) <> current_user)::int AS "ajenas",
                count(*)::int AS "total"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'S')`,
      );
      await cliente.query('BEGIN');
      try {
        await cliente.query('CREATE TABLE prueba_migraciones (id int)');
        await cliente.query('ALTER TABLE productos ADD COLUMN prueba_migraciones int');
      } finally {
        await cliente.query('ROLLBACK');
      }
      return { propios, tablas: rows[0] };
    });

    expect(resultado.propios).toMatchObject({
      rol: rolMigraciones,
      superusuario: false,
      ignoraRls: true,
      creaRoles: false,
    });
    expect(resultado.tablas.ajenas).toBe(0);
    expect(resultado.tablas.total).toBeGreaterThan(TABLAS_APP.length);
  });
  describe('rol de plataforma', function () {
    it('es un rol propio, sin superusuario, BYPASSRLS, CREATEROLE, CREATEDB ni replicación', async function () {
      const propios = await conCliente(poolPlataforma, atributos);

      expect(propios).toEqual({
        rol: rolPlataforma,
        superusuario: false,
        ignoraRls: false,
        creaRoles: false,
        creaBases: false,
        replica: false,
      });
      expect([rolApp, rolMigraciones]).not.toContain(rolPlataforma);
    });

    it('no es dueño de la base, del esquema ni de ningún objeto, ni miembro de otro rol', async function () {
      const [fila] = await conCliente(poolPlataforma, async function (cliente) {
        const { rows } = await cliente.query<{
          objetos: number;
          tipos: number;
          funciones: number;
          esquemas: number;
          base: boolean;
          membresias: number;
        }>(
          `SELECT
             (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS "objetos",
             (SELECT count(*)::int FROM pg_type WHERE typowner = r.oid) AS "tipos",
             (SELECT count(*)::int FROM pg_proc WHERE proowner = r.oid) AS "funciones",
             (SELECT count(*)::int FROM pg_namespace WHERE nspowner = r.oid) AS "esquemas",
             (SELECT datdba = r.oid FROM pg_database WHERE datname = current_database()) AS "base",
             (SELECT count(*)::int FROM pg_auth_members WHERE member = r.oid) AS "membresias"
           FROM pg_roles r WHERE r.rolname = current_user`,
        );
        return rows;
      });

      expect(fila).toEqual({
        objetos: 0,
        tipos: 0,
        funciones: 0,
        esquemas: 0,
        base: false,
        membresias: 0,
      });
    });

    it('solo tiene CONNECT en la base, USAGE en el esquema, SELECT sobre empresas, operadores, planes, suscripciones, cobros, saldos, avisos y terminaciones y EXECUTE sobre la función de consumo de tokens', async function () {
      const concedidos = await privilegiosDe([rolPlataforma]);

      const baseActual = await conCliente(poolPlataforma, async function (cliente) {
        const { rows } = await cliente.query<{ base: string }>(
          'SELECT current_database() AS "base"',
        );
        return rows[0].base;
      });

      expect(concedidos).toEqual([
        { tipo: 'base', objeto: baseActual, rol: rolPlataforma, privilegio: 'CONNECT' },
        { tipo: 'esquema', objeto: 'public', rol: rolPlataforma, privilegio: 'USAGE' },
        ...[
          'ancla_suscripcion(integer)',
          'anular_cobro_suscripcion(text,integer,integer,text)',
          'anular_saldo_suscripcion(text,integer,integer,text)',
          'anular_terminacion_suscripcion(text,integer,integer,text)',
          'aprobar_correccion_vinculo_operador(text,integer,text,text)',
          'aprobar_reclamo_operador(text,integer,integer,text,text)',
          'aprobar_recuperacion_operador(text,integer,text,text,text)',
          'asignar_codigo_empresa(text,integer,text)',
          'avisos_correccion_operador(text,integer)',
          'avisos_en_revision_operador(text,text,text,integer,integer)',
          'avisos_reclamo_operador(text,integer)',
          'avisos_vinculo_operador(text,integer,integer)',
          'borrar_limite_plataforma(text)',
          'cambiar_estado_empresa(text,integer,text,text,integer,text)',
          'cambiar_subdominio_empresa(text,integer,text)',
          'cambios_contacto_reclamo_operador(text,integer)',
          'cerrar_aviso_incierto_operador(text,integer,integer,text,text)',
          'cerrar_sesion_operador(text)',
          'cerrar_terminaciones_programadas()',
          'claves_limites_en_uso()',
          'colas_correo_operador(text,text)',
          'condiciones_reenvio_aviso_operador(text,integer,integer)',
          'confirmar_prueba_correo(text,text,text)',
          'confirmar_totp_operador(text,text,bigint,text[])',
          'consultar_correcciones_vinculo_operador(text,integer,integer,integer,text,text,integer,integer)',
          'consultar_limites_plataforma(text[])',
          'consultar_rechazos_telefono_operador(text,integer,integer,integer)',
          'consultar_reclamo_operador(text,integer)',
          'consultar_reclamos_operador(text,text,integer,integer)',
          'consultar_recuperacion_operador(text,integer)',
          'consultar_recuperaciones_operador(text,text,integer,integer)',
          'consultar_solicitudes_separacion_operador(text,integer,text,integer,integer)',
          'consumir_verificacion_correo_operador(text)',
          'consumo_almacenamiento_operador(text)',
          'contar_limite_operacion(text,integer)',
          'contar_limite_versionado(text,integer,text)',
          'convertir_suspension_manual(text,integer,text,integer,text)',
          'crear_desafio_reautenticacion_operador(text,text)',
          'crear_desafio_webauthn_operador(text,text,text)',
          'crear_empresa(text,text,text,text)',
          'crear_sesion_operador(integer,text)',
          'dominio_por_verificar_operador(text,integer)',
          'dominios_empresa_operador(text,integer)',
          'empresas_dominios_operador(text,text,integer,integer)',
          'estado_mfa_operador(text)',
          'fin_pagado_suscripcion(integer)',
          'historial_reclamo_operador(text,integer)',
          'iniciar_dominio_empresa_operador(text,integer,text,text)',
          'inicio_periodo_suscripcion(date,integer)',
          'invitar_primer_administrador(text,integer,text,text,text)',
          'liquidar_saldo_suscripcion(text,integer,integer,text)',
          'metricas_auditoria_soporte(text,integer)',
          'metricas_detecciones_acceso(text,integer)',
          'passkeys_operador_sesion(text)',
          'periodo_por_cobrar(integer,date)',
          'plazos_aviso_operador(text,integer,integer)',
          'preparar_cierre_aviso_operador(text,integer,integer)',
          'programar_avisos_suscripcion()',
          'proponer_revinculacion_operador(text,integer,integer,text)',
          'proponer_separacion_perfil_operador(text,integer,text)',
          'prueba_correo_confirmada(text)',
          'purgar_limites_plataforma(integer)',
          'purgar_sesiones_operador(integer)',
          'reanudar_cola_correo_operador(text,text,text)',
          'reautenticar_passkey_operador(text,text,text,bigint)',
          'reautenticar_totp_operador(text,bigint)',
          'rechazar_reenvio_sin_permiso_operador(text,integer)',
          'reemplazar_suscripcion_empresa(text,integer,integer,integer,date,numeric,text)',
          'reenviar_aviso_operador(text,integer,integer,text)',
          'reenviar_aviso_revisado_operador(text,integer,integer,text,text,boolean)',
          'regenerar_codigos_recuperacion_operador(text,text[])',
          'registrar_cobro_suscripcion(text,integer,integer,date,numeric,date,text,text)',
          'registrar_fallos_limites_plataforma(text[],integer)',
          'registrar_fallos_limites_versionados(text[],integer,text)',
          'registrar_passkey_operador(text,text,text,text,bytea,bigint,text[],text[])',
          'registrar_rechazo_accion_operador(text,text,text,text,integer,integer)',
          'registrar_saldo_suscripcion(text,integer,integer,text,numeric,text,text)',
          'registrar_suscripcion_empresa(text,integer,integer,date,numeric)',
          'registrar_totp_operador(text,text)',
          'resoluciones_avisos_operador(text,integer,integer)',
          'retirar_dominio_empresa_operador(text,integer,text)',
          'revisar_reclamo_operador(text,integer,text,text,integer)',
          'revisar_recuperacion_operador(text,integer,text,text)',
          'revision_avisos_operador(text,integer,integer,text)',
          'revocar_sesiones_operador(text)',
          'situacion_suscripcion(integer)',
          'solicitar_prueba_correo(text,text,text)',
          'sumar_deteccion_acceso(text,text)',
          'suspender_empresas_por_impago()',
          'suspendida_por_impago(integer)',
          'terminar_suscripcion_empresa(text,integer,integer,text)',
          'totp_operador(text)',
          'usar_codigo_recuperacion_operador(text,text,text)',
          'validar_sesion_operador(text)',
          'verificar_dominio_empresa_operador(text,integer,text[])',
          'verificar_passkey_operador(text,text,text,text,bigint)',
          'verificar_totp_operador(text,text,bigint)',
        ].map(function (objeto) {
          return { tipo: 'rutina', objeto, rol: rolPlataforma, privilegio: 'EXECUTE' };
        }),
        { tipo: 'tabla', objeto: 'avisos_suscripcion', rol: rolPlataforma, privilegio: 'SELECT' },
        { tipo: 'tabla', objeto: 'cobros_suscripcion', rol: rolPlataforma, privilegio: 'SELECT' },
        { tipo: 'tabla', objeto: 'empresas', rol: rolPlataforma, privilegio: 'SELECT' },
        {
          tipo: 'tabla',
          objeto: 'operadores_plataforma',
          rol: rolPlataforma,
          privilegio: 'SELECT',
        },
        { tipo: 'tabla', objeto: 'planes', rol: rolPlataforma, privilegio: 'SELECT' },
        { tipo: 'tabla', objeto: 'saldos_suscripcion', rol: rolPlataforma, privilegio: 'SELECT' },
        { tipo: 'tabla', objeto: 'suscripciones', rol: rolPlataforma, privilegio: 'SELECT' },
        {
          tipo: 'tabla',
          objeto: 'terminaciones_suscripcion',
          rol: rolPlataforma,
          privilegio: 'SELECT',
        },
      ]);
    });

    it('sus privilegios efectivos sobre tablas, secuencias, esquema y base son exactamente esos', async function () {
      const efectivos = await conCliente(poolPlataforma, async function (cliente) {
        const tablas = await cliente.query<{ tabla: string; privilegios: string[] }>(
          `SELECT c.relname AS "tabla",
                  array_remove(ARRAY[
                    CASE WHEN has_table_privilege(c.oid, 'SELECT') THEN 'SELECT' END,
                    CASE WHEN has_table_privilege(c.oid, 'INSERT') THEN 'INSERT' END,
                    CASE WHEN has_table_privilege(c.oid, 'UPDATE') THEN 'UPDATE' END,
                    CASE WHEN has_table_privilege(c.oid, 'DELETE') THEN 'DELETE' END,
                    CASE WHEN has_table_privilege(c.oid, 'TRUNCATE') THEN 'TRUNCATE' END,
                    CASE WHEN has_table_privilege(c.oid, 'REFERENCES') THEN 'REFERENCES' END,
                    CASE WHEN has_table_privilege(c.oid, 'TRIGGER') THEN 'TRIGGER' END
                  ], NULL) AS "privilegios"
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
             AND (has_table_privilege(c.oid, 'SELECT') OR has_table_privilege(c.oid, 'INSERT')
               OR has_table_privilege(c.oid, 'UPDATE') OR has_table_privilege(c.oid, 'DELETE')
               OR has_table_privilege(c.oid, 'TRUNCATE') OR has_table_privilege(c.oid, 'REFERENCES')
               OR has_table_privilege(c.oid, 'TRIGGER'))
           ORDER BY 1`,
        );
        const secuencias = await cliente.query<{ total: number }>(
          `SELECT count(*)::int AS "total"
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'S'
             AND (has_sequence_privilege(c.oid, 'USAGE') OR has_sequence_privilege(c.oid, 'SELECT')
               OR has_sequence_privilege(c.oid, 'UPDATE'))`,
        );
        const otros = await cliente.query<{
          usoEsquema: boolean;
          crearEnEsquema: boolean;
          conectar: boolean;
          crearEnBase: boolean;
          temporales: boolean;
          contarDesarrolladores: boolean;
          consumirVerificacion: boolean;
        }>(
          `SELECT has_schema_privilege('public', 'USAGE') AS "usoEsquema",
                  has_schema_privilege('public', 'CREATE') AS "crearEnEsquema",
                  has_database_privilege(current_database(), 'CONNECT') AS "conectar",
                  has_database_privilege(current_database(), 'CREATE') AS "crearEnBase",
                  has_database_privilege(current_database(), 'TEMPORARY') AS "temporales",
                  has_function_privilege('contar_desarrolladores_activos()', 'EXECUTE') AS "contarDesarrolladores",
                  has_function_privilege('consumir_verificacion_correo_operador(text)', 'EXECUTE') AS "consumirVerificacion"`,
        );
        return { tablas: tablas.rows, secuencias: secuencias.rows[0].total, otros: otros.rows[0] };
      });

      expect(efectivos.tablas).toEqual([
        { tabla: 'avisos_suscripcion', privilegios: ['SELECT'] },
        { tabla: 'cobros_suscripcion', privilegios: ['SELECT'] },
        { tabla: 'empresas', privilegios: ['SELECT'] },
        { tabla: 'operadores_plataforma', privilegios: ['SELECT'] },
        { tabla: 'planes', privilegios: ['SELECT'] },
        { tabla: 'saldos_suscripcion', privilegios: ['SELECT'] },
        { tabla: 'suscripciones', privilegios: ['SELECT'] },
        { tabla: 'terminaciones_suscripcion', privilegios: ['SELECT'] },
      ]);
      expect(efectivos.secuencias).toBe(0);
      expect(efectivos.otros).toEqual({
        usoEsquema: true,
        crearEnEsquema: false,
        conectar: true,
        crearEnBase: false,
        temporales: false,
        contarDesarrolladores: false,
        consumirVerificacion: true,
      });
    });

    it('lee operadores de plataforma', async function () {
      const total = await conCliente(poolPlataforma, async function (cliente) {
        const { rows } = await cliente.query<{ total: number }>(
          'SELECT count(*)::int AS "total" FROM operadores_plataforma',
        );
        return rows[0].total;
      });

      expect(total).toBeGreaterThanOrEqual(0);
    });

    it('lee empresas', async function () {
      const filas = await conCliente(poolPlataforma, async function (cliente) {
        const { rows } = await cliente.query<{ id: number }>('SELECT id FROM empresas ORDER BY id');
        return rows;
      });

      expect(filas).toContainEqual({ id: 1 });
    });

    it.each([
      ['crear una empresa', "INSERT INTO empresas (nombre, identificador) VALUES ('Otra', 'otra')"],
      ['actualizar una empresa', "UPDATE empresas SET nombre = 'Cambiada' WHERE id = 1"],
      ['borrar una empresa', 'DELETE FROM empresas WHERE id = 1'],
      ['vaciar empresas', 'TRUNCATE empresas'],
      [
        'crear operadores',
        "INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en) VALUES ('Operador', 'operador@prueba.co', '$argon2id$v=19$m=19456,t=2,p=1$x$y', now())",
      ],
      ['actualizar operadores', 'UPDATE operadores_plataforma SET activo = false'],
      ['borrar operadores', 'DELETE FROM operadores_plataforma'],
      ['vaciar operadores', 'TRUNCATE operadores_plataforma'],
      ['usar la secuencia de operadores', "SELECT nextval('operadores_plataforma_id_seq')"],
      ['leer tokens de verificación', 'SELECT * FROM verificaciones_correo_operador'],
      [
        'crear tokens de verificación',
        "INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en) VALUES (1, repeat('a', 64), now() + interval '1 day')",
      ],
      ['marcar tokens usados', 'UPDATE verificaciones_correo_operador SET usado_en = now()'],
      ['revocar tokens', 'UPDATE verificaciones_correo_operador SET revocado_en = now()'],
      ['borrar tokens', 'DELETE FROM verificaciones_correo_operador'],
      ['vaciar tokens', 'TRUNCATE verificaciones_correo_operador'],
      ['usar la secuencia de tokens', "SELECT nextval('verificaciones_correo_operador_id_seq')"],
      ['leer sesiones de operadores', 'SELECT * FROM sesiones_operador'],
      [
        'crear sesiones de operadores',
        "INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en) VALUES (1, repeat('a', 64), 1, now() + interval '12 hours')",
      ],
      [
        'actualizar sesiones de operadores',
        'UPDATE sesiones_operador SET ultima_actividad_en = now()',
      ],
      [
        'cerrar sesiones de operadores',
        "UPDATE sesiones_operador SET cerrada_en = now(), motivo_cierre = 'cierre'",
      ],
      ['borrar sesiones de operadores', 'DELETE FROM sesiones_operador'],
      ['vaciar sesiones de operadores', 'TRUNCATE sesiones_operador'],
      ['usar la secuencia de sesiones', "SELECT nextval('sesiones_operador_id_seq')"],
      ['leer la secuencia de sesiones', 'SELECT last_value FROM sesiones_operador_id_seq'],
      ['leer el historial de migraciones', 'SELECT * FROM _prisma_migrations'],
      ['crear una tabla', 'CREATE TABLE prueba_plataforma (id int)'],
      ['crear una tabla temporal', 'CREATE TEMPORARY TABLE prueba_plataforma (id int)'],
      ['adoptar el rol de migraciones', 'SET ROLE PLACEHOLDER_MIGRACIONES'],
      ['adoptar el rol de la api', 'SET ROLE PLACEHOLDER_APP'],
    ])('no puede %s', async function (_caso, plantilla) {
      const sentencia = plantilla
        .replace('PLACEHOLDER_MIGRACIONES', rolMigraciones)
        .replace('PLACEHOLDER_APP', rolApp);
      const error = await conCliente(poolPlataforma, function (cliente) {
        return fallaPorPrivilegio(cliente, sentencia);
      });

      expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it.each(TABLAS_NEGOCIO_PLATAFORMA)(
      'no lee %s, ni sin contexto ni fijando app.empresa_id',
      async function (tabla) {
        const errores = await conCliente(poolPlataforma, async function (cliente) {
          const sinContexto = await fallaPorPrivilegio(cliente, `SELECT * FROM ${tabla} LIMIT 1`);
          await cliente.query('BEGIN');
          let conContexto: DatabaseError | null = null;
          try {
            await cliente.query("SELECT set_config('app.empresa_id', '1', true)");
            await cliente.query(`SELECT * FROM ${tabla} LIMIT 1`);
          } catch (error) {
            conContexto = error as DatabaseError;
          } finally {
            await cliente.query('ROLLBACK');
          }
          return { sinContexto: sinContexto.code, conContexto: conContexto?.code };
        });

        expect(errores).toEqual({
          sinContexto: PRIVILEGIO_INSUFICIENTE,
          conContexto: PRIVILEGIO_INSUFICIENTE,
        });
      },
    );

    it('volver a ejecutar la preparación de roles deja los mismos privilegios en los tres roles', async function () {
      const roles = [rolMigraciones, rolApp, rolPlataforma];
      const antes = await privilegiosDe(roles);

      reaplicarPrivilegios(2);
      const despues = await privilegiosDe(roles);

      expect(despues).toEqual(antes);
      expect(
        despues.filter(function (fila) {
          return fila.rol === rolPlataforma;
        }),
      ).toHaveLength(107);
    }, 30_000);
  });

  describe('rol de aprovisionamiento de operadores', function () {
    it('es un rol propio, sin superusuario, BYPASSRLS, CREATEROLE, CREATEDB ni replicación', async function () {
      const propios = await conCliente(poolOperadoresAdmin, async function (cliente) {
        const basicos = await atributos(cliente);
        const { rows } = await cliente.query<{ login: boolean; hereda: boolean }>(
          `SELECT rolcanlogin AS "login", rolinherit AS "hereda"
           FROM pg_roles WHERE rolname = current_user`,
        );
        return { ...basicos, ...rows[0] };
      });

      expect(propios).toEqual({
        rol: rolOperadoresAdmin,
        superusuario: false,
        ignoraRls: false,
        creaRoles: false,
        creaBases: false,
        replica: false,
        login: true,
        hereda: false,
      });
      expect([rolApp, rolMigraciones, rolPlataforma]).not.toContain(rolOperadoresAdmin);
    });

    it('no es dueño de la base, del esquema ni de ningún objeto, ni miembro de otro rol, ni tiene miembros', async function () {
      const [fila] = await conCliente(poolOperadoresAdmin, async function (cliente) {
        const { rows } = await cliente.query<{
          objetos: number;
          tipos: number;
          funciones: number;
          esquemas: number;
          base: boolean;
          membresias: number;
          miembros: number;
        }>(
          `SELECT
             (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS "objetos",
             (SELECT count(*)::int FROM pg_type WHERE typowner = r.oid) AS "tipos",
             (SELECT count(*)::int FROM pg_proc WHERE proowner = r.oid) AS "funciones",
             (SELECT count(*)::int FROM pg_namespace WHERE nspowner = r.oid) AS "esquemas",
             (SELECT datdba = r.oid FROM pg_database WHERE datname = current_database()) AS "base",
             (SELECT count(*)::int FROM pg_auth_members WHERE member = r.oid) AS "membresias",
             (SELECT count(*)::int FROM pg_auth_members WHERE roleid = r.oid) AS "miembros"
           FROM pg_roles r WHERE r.rolname = current_user`,
        );
        return rows;
      });

      expect(fila).toEqual({
        objetos: 0,
        tipos: 0,
        funciones: 0,
        esquemas: 0,
        base: false,
        membresias: 0,
        miembros: 0,
      });
    });

    it('solo tiene CONNECT, USAGE en el esquema, privilegios por columna sobre operadores, SELECT/INSERT/UPDATE (revocado_en) sobre tokens y USAGE en sus secuencias', async function () {
      const concedidos = await privilegiosDe([rolOperadoresAdmin]);
      const baseActual = await conCliente(poolOperadoresAdmin, async function (cliente) {
        const { rows } = await cliente.query<{ base: string }>(
          'SELECT current_database() AS "base"',
        );
        return rows[0].base;
      });
      function deColumnas(privilegio: string, columnas: string[]): Privilegio[] {
        return columnas.map(function (columna) {
          return {
            tipo: 'columna',
            objeto: `operadores_plataforma.${columna}`,
            rol: rolOperadoresAdmin,
            privilegio,
          };
        });
      }

      expect(ordenarPrivilegios(concedidos)).toEqual(
        ordenarPrivilegios([
          { tipo: 'base', objeto: baseActual, rol: rolOperadoresAdmin, privilegio: 'CONNECT' },
          { tipo: 'esquema', objeto: 'public', rol: rolOperadoresAdmin, privilegio: 'USAGE' },
          ...deColumnas('SELECT', COLUMNAS_LECTURA_OPERADORES),
          ...deColumnas('INSERT', COLUMNAS_ALTA_OPERADORES),
          ...deColumnas('UPDATE', COLUMNAS_ACTUALIZABLES_OPERADORES),
          {
            tipo: 'columna',
            objeto: 'verificaciones_correo_operador.revocado_en',
            rol: rolOperadoresAdmin,
            privilegio: 'UPDATE',
          },
          {
            tipo: 'tabla',
            objeto: 'operadores_plataforma_id_seq',
            rol: rolOperadoresAdmin,
            privilegio: 'USAGE',
          },
          {
            tipo: 'tabla',
            objeto: 'verificaciones_correo_operador',
            rol: rolOperadoresAdmin,
            privilegio: 'INSERT',
          },
          {
            tipo: 'tabla',
            objeto: 'verificaciones_correo_operador',
            rol: rolOperadoresAdmin,
            privilegio: 'SELECT',
          },
          {
            tipo: 'tabla',
            objeto: 'verificaciones_correo_operador_id_seq',
            rol: rolOperadoresAdmin,
            privilegio: 'USAGE',
          },
        ]),
      );
    });

    it('sus privilegios efectivos sobre tablas, columnas, secuencias, esquema, base y funciones son exactamente esos', async function () {
      const efectivos = await conCliente(poolOperadoresAdmin, async function (cliente) {
        const tablas = await cliente.query<{ tabla: string; privilegios: string[] }>(
          `SELECT c.relname AS "tabla",
                  array_remove(ARRAY[
                    CASE WHEN has_table_privilege(c.oid, 'SELECT') THEN 'SELECT' END,
                    CASE WHEN has_table_privilege(c.oid, 'INSERT') THEN 'INSERT' END,
                    CASE WHEN has_table_privilege(c.oid, 'UPDATE') THEN 'UPDATE' END,
                    CASE WHEN has_table_privilege(c.oid, 'DELETE') THEN 'DELETE' END,
                    CASE WHEN has_table_privilege(c.oid, 'TRUNCATE') THEN 'TRUNCATE' END,
                    CASE WHEN has_table_privilege(c.oid, 'REFERENCES') THEN 'REFERENCES' END,
                    CASE WHEN has_table_privilege(c.oid, 'TRIGGER') THEN 'TRIGGER' END
                  ], NULL) AS "privilegios"
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
             AND (has_table_privilege(c.oid, 'SELECT') OR has_table_privilege(c.oid, 'INSERT')
               OR has_table_privilege(c.oid, 'UPDATE') OR has_table_privilege(c.oid, 'DELETE')
               OR has_table_privilege(c.oid, 'TRUNCATE') OR has_table_privilege(c.oid, 'REFERENCES')
               OR has_table_privilege(c.oid, 'TRIGGER')
               OR has_any_column_privilege(c.oid, 'SELECT, INSERT, UPDATE, REFERENCES'))
           ORDER BY c.relname COLLATE "C"`,
        );
        const columnas = await cliente.query<{
          tabla: string;
          columna: string;
          privilegios: string[];
        }>(
          `SELECT c.relname AS "tabla", t.attname::text AS "columna",
                  array_remove(ARRAY[
                    CASE WHEN has_column_privilege(t.attrelid, t.attnum, 'SELECT') THEN 'SELECT' END,
                    CASE WHEN has_column_privilege(t.attrelid, t.attnum, 'INSERT') THEN 'INSERT' END,
                    CASE WHEN has_column_privilege(t.attrelid, t.attnum, 'UPDATE') THEN 'UPDATE' END,
                    CASE WHEN has_column_privilege(t.attrelid, t.attnum, 'REFERENCES') THEN 'REFERENCES' END
                  ], NULL) AS "privilegios"
           FROM pg_attribute t
           JOIN pg_class c ON c.oid = t.attrelid
           JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
             AND t.attnum > 0 AND NOT t.attisdropped
             AND has_any_column_privilege(c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
           ORDER BY c.relname COLLATE "C", t.attname COLLATE "C"`,
        );
        const secuencias = await cliente.query<{ secuencia: string; privilegios: string[] }>(
          `SELECT c.relname AS "secuencia",
                  array_remove(ARRAY[
                    CASE WHEN has_sequence_privilege(c.oid, 'USAGE') THEN 'USAGE' END,
                    CASE WHEN has_sequence_privilege(c.oid, 'SELECT') THEN 'SELECT' END,
                    CASE WHEN has_sequence_privilege(c.oid, 'UPDATE') THEN 'UPDATE' END
                  ], NULL) AS "privilegios"
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'S'
             AND (has_sequence_privilege(c.oid, 'USAGE') OR has_sequence_privilege(c.oid, 'SELECT')
               OR has_sequence_privilege(c.oid, 'UPDATE'))
           ORDER BY c.relname COLLATE "C"`,
        );
        const otros = await cliente.query<{
          usoEsquema: boolean;
          crearEnEsquema: boolean;
          conectar: boolean;
          crearEnBase: boolean;
          temporales: boolean;
          contarDesarrolladores: boolean;
          consumirVerificacion: boolean;
        }>(
          `SELECT has_schema_privilege('public', 'USAGE') AS "usoEsquema",
                  has_schema_privilege('public', 'CREATE') AS "crearEnEsquema",
                  has_database_privilege(current_database(), 'CONNECT') AS "conectar",
                  has_database_privilege(current_database(), 'CREATE') AS "crearEnBase",
                  has_database_privilege(current_database(), 'TEMPORARY') AS "temporales",
                  has_function_privilege('contar_desarrolladores_activos()', 'EXECUTE') AS "contarDesarrolladores",
                  has_function_privilege('consumir_verificacion_correo_operador(text)', 'EXECUTE') AS "consumirVerificacion"`,
        );
        return {
          tablas: tablas.rows,
          columnas: columnas.rows,
          secuencias: secuencias.rows,
          otros: otros.rows[0],
        };
      });
      function privilegiosDeOperadores(columna: string): string[] {
        return [
          ['SELECT', COLUMNAS_LECTURA_OPERADORES],
          ['INSERT', COLUMNAS_ALTA_OPERADORES],
          ['UPDATE', COLUMNAS_ACTUALIZABLES_OPERADORES],
        ]
          .filter(function ([, columnas]) {
            return (columnas as string[]).includes(columna);
          })
          .map(function ([privilegio]) {
            return privilegio as string;
          });
      }

      expect(efectivos.tablas).toEqual([
        { tabla: 'operadores_plataforma', privilegios: [] },
        { tabla: 'verificaciones_correo_operador', privilegios: ['SELECT', 'INSERT'] },
      ]);
      expect(efectivos.columnas).toEqual([
        ...[
          'activo',
          'actualizado_en',
          'contrasena_hash',
          'correo',
          'correo_verificado_en',
          'creado_en',
          'id',
          'nombre',
          'permisos',
          'version_credencial',
        ].map(function (columna) {
          return {
            tabla: 'operadores_plataforma',
            columna,
            privilegios: privilegiosDeOperadores(columna),
          };
        }),
        ...[
          'actualizado_en',
          'creado_en',
          'id',
          'operador_id',
          'revocado_en',
          'token_hash',
          'usado_en',
          'vence_en',
        ].map(function (columna) {
          return {
            tabla: 'verificaciones_correo_operador',
            columna,
            privilegios:
              columna === 'revocado_en' ? ['SELECT', 'INSERT', 'UPDATE'] : ['SELECT', 'INSERT'],
          };
        }),
      ]);
      expect(
        efectivos.columnas.find(function (fila) {
          return fila.columna === 'correo_verificado_en';
        }),
      ).toEqual({
        tabla: 'operadores_plataforma',
        columna: 'correo_verificado_en',
        privilegios: ['SELECT'],
      });
      expect(efectivos.secuencias).toEqual([
        { secuencia: 'operadores_plataforma_id_seq', privilegios: ['USAGE'] },
        { secuencia: 'verificaciones_correo_operador_id_seq', privilegios: ['USAGE'] },
      ]);
      expect(efectivos.otros).toEqual({
        usoEsquema: true,
        crearEnEsquema: false,
        conectar: true,
        crearEnBase: false,
        temporales: false,
        contarDesarrolladores: false,
        consumirVerificacion: false,
      });
    });

    it('hace las operaciones de 15b-3 y 15b-4c dejando correo_verificado_en nulo', async function () {
      const resultado = await conCliente(poolOperadoresAdmin, async function (cliente) {
        await cliente.query('BEGIN');
        try {
          await cliente.query(
            `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
             VALUES ('Operador del ciclo', 'ciclo.privilegios@prueba.co', $1, now())
             RETURNING id`,
            [HASH_OPERADOR],
          );
          const bloqueado = await cliente.query<{ activo: boolean; verificado: boolean }>(
            `SELECT id, activo, correo_verificado_en IS NOT NULL AS "verificado"
             FROM operadores_plataforma WHERE correo = $1
             FOR UPDATE`,
            ['ciclo.privilegios@prueba.co'],
          );
          const restablecido = await cliente.query<{ version: number }>(
            `UPDATE operadores_plataforma
             SET contrasena_hash = $2, version_credencial = version_credencial + 1, actualizado_en = now()
             WHERE correo = $1
             RETURNING id, version_credencial AS "version"`,
            ['ciclo.privilegios@prueba.co', `${HASH_OPERADOR}x`],
          );
          const desactivado = await cliente.query<{ version: number }>(
            `UPDATE operadores_plataforma
             SET activo = false, version_credencial = version_credencial + 1, actualizado_en = now()
             WHERE correo = $1 AND activo
             RETURNING id, version_credencial AS "version"`,
            ['ciclo.privilegios@prueba.co'],
          );
          const consultado = await cliente.query<{ version: number }>(
            `SELECT id, version_credencial AS "version" FROM operadores_plataforma WHERE correo = $1`,
            ['ciclo.privilegios@prueba.co'],
          );
          return {
            bloqueado: bloqueado.rows,
            restablecido: restablecido.rows[0].version,
            desactivado: desactivado.rows[0].version,
            consultado: consultado.rows[0].version,
          };
        } finally {
          await cliente.query('ROLLBACK');
        }
      });

      expect(resultado).toEqual({
        bloqueado: [{ id: expect.any(Number) as number, activo: true, verificado: false }],
        restablecido: 2,
        desactivado: 3,
        consultado: 3,
      });
    });

    it('un operador creado por el rol queda con correo_verificado_en nulo', async function () {
      const correo = 'nulo.privilegios@prueba.co';
      const verificado = await conCliente(poolOperadoresAdmin, async function (cliente) {
        await cliente.query('BEGIN');
        try {
          await cliente.query(
            `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
             VALUES ('Operador nulo', $1, $2, now())`,
            [correo, HASH_OPERADOR],
          );
          const { rows } = await cliente.query<{ nulo: boolean }>(
            'SELECT correo_verificado_en IS NULL AS "nulo" FROM operadores_plataforma WHERE correo = $1',
            [correo],
          );
          return rows[0].nulo;
        } finally {
          await cliente.query('ROLLBACK');
        }
      });

      expect(verificado).toBe(true);
    });

    it.each([
      [
        'crear un operador ya verificado',
        `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en, correo_verificado_en)
         VALUES ('Verificado', 'insert.verificado@prueba.co', '${HASH_OPERADOR}', now(), now())`,
      ],
      [
        'crear un operador fijando correo_verificado_en en nulo',
        `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en, correo_verificado_en)
         VALUES ('Nulo explícito', 'insert.nulo@prueba.co', '${HASH_OPERADOR}', now(), NULL)`,
      ],
      [
        'marcar operadores como verificados',
        'UPDATE operadores_plataforma SET correo_verificado_en = now()',
      ],
      [
        'quitar la verificación de operadores',
        'UPDATE operadores_plataforma SET correo_verificado_en = NULL',
      ],
      [
        'insertar con un upsert que verifique',
        `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
         VALUES ('Upsert', 'upsert.verificado@prueba.co', '${HASH_OPERADOR}', now())
         ON CONFLICT (correo) DO UPDATE SET correo_verificado_en = now()`,
      ],
      ['cambiar el nombre de un operador', "UPDATE operadores_plataforma SET nombre = 'Otro'"],
      [
        'cambiar el correo de un operador',
        "UPDATE operadores_plataforma SET correo = 'otro@prueba.co'",
      ],
      ['cambiar el id de un operador', 'UPDATE operadores_plataforma SET id = id'],
      [
        'cambiar la fecha de creación de un operador',
        'UPDATE operadores_plataforma SET creado_en = now()',
      ],
      [
        'leer los hashes de contraseña',
        'SELECT contrasena_hash FROM operadores_plataforma LIMIT 1',
      ],
      ['leer todas las columnas de operadores', 'SELECT * FROM operadores_plataforma LIMIT 1'],
    ])('no puede %s', async function (_caso, sentencia) {
      const error = await conCliente(poolOperadoresAdmin, function (cliente) {
        return fallaPorPrivilegio(cliente, sentencia);
      });

      expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it('no puede marcar el correo como verificado ni después de emitir un token', async function () {
      const resultado = await conCliente(poolOperadoresAdmin, async function (cliente) {
        await cliente.query('BEGIN');
        try {
          const operador = await cliente.query<{ id: number }>(
            `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
             VALUES ('Operador con token', 'verificar.token@prueba.co', $1, now())
             RETURNING id`,
            [HASH_OPERADOR],
          );
          const id = operador.rows[0].id;
          await cliente.query(
            `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
             VALUES ($1, repeat('9', 64), now() + interval '24 hours')`,
            [id],
          );
          const errores: (string | undefined)[] = [];
          for (const sentencia of [
            'UPDATE operadores_plataforma SET correo_verificado_en = now() WHERE id = $1',
            `UPDATE operadores_plataforma SET correo_verificado_en = now(), actualizado_en = now()
             WHERE id = $1 AND activo`,
            'UPDATE verificaciones_correo_operador SET usado_en = now() WHERE operador_id = $1',
          ]) {
            await cliente.query('SAVEPOINT intento');
            try {
              await cliente.query(sentencia, [id]);
              errores.push(undefined);
            } catch (error) {
              errores.push((error as DatabaseError).code);
            }
            await cliente.query('ROLLBACK TO SAVEPOINT intento');
          }
          const { rows } = await cliente.query<{ nulo: boolean }>(
            'SELECT correo_verificado_en IS NULL AS "nulo" FROM operadores_plataforma WHERE id = $1',
            [id],
          );
          return { errores, sigueSinVerificar: rows[0].nulo };
        } finally {
          await cliente.query('ROLLBACK');
        }
      });

      expect(resultado).toEqual({
        errores: [PRIVILEGIO_INSUFICIENTE, PRIVILEGIO_INSUFICIENTE, PRIVILEGIO_INSUFICIENTE],
        sigueSinVerificar: true,
      });
    });

    it('lee, crea y actualiza operadores', async function () {
      const resultado = await conCliente(poolOperadoresAdmin, async function (cliente) {
        await cliente.query('BEGIN');
        try {
          const creado = await cliente.query<{ id: number }>(
            `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
             VALUES ('Operador aprovisionado', 'aprovisionado@prueba.co', $1, now())
             RETURNING id`,
            [HASH_OPERADOR],
          );
          const id = creado.rows[0].id;
          const actualizado = await cliente.query(
            `UPDATE operadores_plataforma
             SET activo = false, version_credencial = version_credencial + 1, actualizado_en = now()
             WHERE id = $1`,
            [id],
          );
          const leido = await cliente.query<{
            correo: string;
            activo: boolean;
            version: number;
          }>(
            `SELECT correo, activo, version_credencial AS "version"
             FROM operadores_plataforma WHERE id = $1`,
            [id],
          );
          return { id, actualizadas: actualizado.rowCount, leido: leido.rows[0] };
        } finally {
          await cliente.query('ROLLBACK');
        }
      });

      expect(Number.isInteger(resultado.id)).toBe(true);
      expect(resultado.actualizadas).toBe(1);
      expect(resultado.leido).toEqual({
        correo: 'aprovisionado@prueba.co',
        activo: false,
        version: 2,
      });
    });

    it('emite, lee y revoca tokens de verificación', async function () {
      const resultado = await conCliente(poolOperadoresAdmin, async function (cliente) {
        await cliente.query('BEGIN');
        try {
          const operador = await cliente.query<{ id: number }>(
            `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
             VALUES ('Operador con token', 'token.aprovisionado@prueba.co', $1, now())
             RETURNING id`,
            [HASH_OPERADOR],
          );
          const operadorId = operador.rows[0].id;
          const emitido = await cliente.query<{ id: number }>(
            `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
             VALUES ($1, repeat('b', 64), now() + interval '24 hours')
             RETURNING id`,
            [operadorId],
          );
          const revocado = await cliente.query(
            'UPDATE verificaciones_correo_operador SET revocado_en = now() WHERE id = $1',
            [emitido.rows[0].id],
          );
          const nuevo = await cliente.query<{ id: number }>(
            `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
             VALUES ($1, repeat('c', 64), now() + interval '24 hours')
             RETURNING id`,
            [operadorId],
          );
          const leidos = await cliente.query<{ revocado: boolean }>(
            `SELECT revocado_en IS NOT NULL AS "revocado"
             FROM verificaciones_correo_operador WHERE operador_id = $1 ORDER BY id`,
            [operadorId],
          );
          return {
            revocadas: revocado.rowCount,
            nuevo: nuevo.rows[0].id > emitido.rows[0].id,
            leidos: leidos.rows,
          };
        } finally {
          await cliente.query('ROLLBACK');
        }
      });

      expect(resultado).toEqual({
        revocadas: 1,
        nuevo: true,
        leidos: [{ revocado: true }, { revocado: false }],
      });
    });

    it('no puede reabrir un token revocado aunque no haya otro pendiente, y sí emitir uno nuevo', async function () {
      const resultado = await conCliente(poolOperadoresAdmin, async function (cliente) {
        await cliente.query('BEGIN');
        try {
          const operador = await cliente.query<{ id: number }>(
            `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
             VALUES ('Operador revocado', 'revocado.aprovisionado@prueba.co', $1, now())
             RETURNING id`,
            [HASH_OPERADOR],
          );
          const operadorId = operador.rows[0].id;
          const emitido = await cliente.query<{ id: number }>(
            `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
             VALUES ($1, repeat('e', 64), now() + interval '24 hours')
             RETURNING id`,
            [operadorId],
          );
          const id = emitido.rows[0].id;
          await cliente.query(
            'UPDATE verificaciones_correo_operador SET revocado_en = now() WHERE id = $1',
            [id],
          );
          const pendientes = await cliente.query<{ total: number }>(
            `SELECT count(*)::int AS "total" FROM verificaciones_correo_operador
             WHERE operador_id = $1 AND usado_en IS NULL AND revocado_en IS NULL`,
            [operadorId],
          );
          const errores: (string | undefined)[] = [];
          for (const sentencia of [
            'UPDATE verificaciones_correo_operador SET revocado_en = NULL WHERE id = $1',
            "UPDATE verificaciones_correo_operador SET revocado_en = now() + interval '1 hour' WHERE id = $1",
          ]) {
            await cliente.query('SAVEPOINT intento');
            try {
              await cliente.query(sentencia, [id]);
              errores.push(undefined);
            } catch (error) {
              errores.push(`${(error as DatabaseError).code} ${(error as DatabaseError).message}`);
            }
            await cliente.query('ROLLBACK TO SAVEPOINT intento');
          }
          const sigueRevocado = await cliente.query<{ revocado: boolean }>(
            `SELECT revocado_en IS NOT NULL AS "revocado"
             FROM verificaciones_correo_operador WHERE id = $1`,
            [id],
          );
          const nuevo = await cliente.query<{ id: number }>(
            `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
             VALUES ($1, repeat('f', 64), now() + interval '24 hours')
             RETURNING id`,
            [operadorId],
          );
          return {
            pendientesAlReabrir: pendientes.rows[0].total,
            errores,
            sigueRevocado: sigueRevocado.rows[0].revocado,
            nuevoEmitido: nuevo.rows[0].id > id,
          };
        } finally {
          await cliente.query('ROLLBACK');
        }
      });

      expect(resultado).toEqual({
        pendientesAlReabrir: 0,
        errores: [
          '23514 verificaciones_correo_operador_revocacion_definitiva',
          '23514 verificaciones_correo_operador_revocacion_definitiva',
        ],
        sigueRevocado: true,
        nuevoEmitido: true,
      });
    });

    it.each([
      [
        'cambiar la fecha de actualización de un token',
        'UPDATE verificaciones_correo_operador SET actualizado_en = now()',
      ],
      ['marcar tokens usados', 'UPDATE verificaciones_correo_operador SET usado_en = now()'],
      [
        'cambiar el hash de un token',
        "UPDATE verificaciones_correo_operador SET token_hash = repeat('d', 64)",
      ],
      [
        'cambiar el vencimiento de un token',
        "UPDATE verificaciones_correo_operador SET vence_en = now() + interval '30 days'",
      ],
      [
        'cambiar el operador de un token',
        'UPDATE verificaciones_correo_operador SET operador_id = operador_id',
      ],
      ['borrar tokens', 'DELETE FROM verificaciones_correo_operador'],
      ['vaciar tokens', 'TRUNCATE verificaciones_correo_operador'],
      [
        'leer la secuencia de tokens',
        'SELECT last_value FROM verificaciones_correo_operador_id_seq',
      ],
      [
        'mover la secuencia de tokens',
        "SELECT setval('verificaciones_correo_operador_id_seq', 1000)",
      ],
      ['borrar operadores', 'DELETE FROM operadores_plataforma'],
      ['vaciar operadores', 'TRUNCATE operadores_plataforma'],
      ['leer la secuencia de operadores', 'SELECT last_value FROM operadores_plataforma_id_seq'],
      ['mover la secuencia de operadores', "SELECT setval('operadores_plataforma_id_seq', 1000)"],
      ['leer sesiones de operadores', 'SELECT * FROM sesiones_operador'],
      [
        'crear sesiones de operadores',
        "INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en) VALUES (1, repeat('a', 64), 1, now() + interval '12 hours')",
      ],
      [
        'actualizar sesiones de operadores',
        'UPDATE sesiones_operador SET ultima_actividad_en = now()',
      ],
      [
        'cerrar sesiones de operadores',
        "UPDATE sesiones_operador SET cerrada_en = now(), motivo_cierre = 'cierre'",
      ],
      ['borrar sesiones de operadores', 'DELETE FROM sesiones_operador'],
      ['vaciar sesiones de operadores', 'TRUNCATE sesiones_operador'],
      ['usar la secuencia de sesiones', "SELECT nextval('sesiones_operador_id_seq')"],
      ['leer la secuencia de sesiones', 'SELECT last_value FROM sesiones_operador_id_seq'],
      ['usar la secuencia de productos', "SELECT nextval('productos_id_seq')"],
      ['usar la secuencia de usuarios', "SELECT nextval('usuarios_id_seq')"],
      ['leer empresas', 'SELECT * FROM empresas LIMIT 1'],
      ['crear empresas', "INSERT INTO empresas (nombre, identificador) VALUES ('Otra', 'otra')"],
      ['leer el historial de migraciones', 'SELECT * FROM _prisma_migrations'],
      ['ejecutar funciones de la api', 'SELECT contar_desarrolladores_activos()'],
      ['consultar empresas con avisos', 'SELECT empresas_con_avisos_pendientes()'],
      ['consultar el plazo del correo', "SELECT plazo_correo_vigente('')"],
      ['gastar el cupo de avisos', "SELECT cupo_avisos_disponible('', 1)"],
      ['cambiar el plazo del correo', "SELECT registrar_plazo_correo('cuenta', '', 1)"],
      ['crear una tabla', 'CREATE TABLE prueba_operadores (id int)'],
      ['crear una tabla temporal', 'CREATE TEMPORARY TABLE prueba_operadores (id int)'],
      ['darse CREATEROLE', 'ALTER ROLE CURRENT_USER CREATEROLE'],
      ['darse BYPASSRLS', 'ALTER ROLE CURRENT_USER BYPASSRLS'],
      ['darse CREATEDB', 'ALTER ROLE CURRENT_USER CREATEDB'],
      ['darse SUPERUSER', 'ALTER ROLE CURRENT_USER SUPERUSER'],
      ['darse REPLICATION', 'ALTER ROLE CURRENT_USER REPLICATION'],
      ['darse INHERIT', 'ALTER ROLE CURRENT_USER INHERIT'],
      ['cambiar su vigencia', "ALTER ROLE CURRENT_USER VALID UNTIL 'infinity'"],
      ['cambiar su límite de conexiones', 'ALTER ROLE CURRENT_USER CONNECTION LIMIT 5'],
      ['cambiar la contraseña de otro rol', "ALTER ROLE PLACEHOLDER_APP PASSWORD 'otra-clave'"],
      ['adoptar el rol de migraciones', 'SET ROLE PLACEHOLDER_MIGRACIONES'],
      ['adoptar el rol de la api', 'SET ROLE PLACEHOLDER_APP'],
      ['adoptar el rol de plataforma', 'SET ROLE PLACEHOLDER_PLATAFORMA'],
      ['hacerse miembro del rol de migraciones', 'GRANT PLACEHOLDER_MIGRACIONES TO CURRENT_USER'],
      [
        'suplantar la sesión del rol de migraciones',
        'SET SESSION AUTHORIZATION PLACEHOLDER_MIGRACIONES',
      ],
    ])('no puede %s', async function (_caso, plantilla) {
      const sentencia = plantilla
        .replace('PLACEHOLDER_MIGRACIONES', rolMigraciones)
        .replace('PLACEHOLDER_APP', rolApp)
        .replace('PLACEHOLDER_PLATAFORMA', rolPlataforma);
      const error = await conCliente(poolOperadoresAdmin, function (cliente) {
        return fallaPorPrivilegio(cliente, sentencia);
      });

      expect(error.code).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it.each(TABLAS_NEGOCIO_PLATAFORMA)(
      'no lee %s, ni sin contexto ni fijando app.empresa_id',
      async function (tabla) {
        const errores = await conCliente(poolOperadoresAdmin, async function (cliente) {
          const sinContexto = await fallaPorPrivilegio(cliente, `SELECT * FROM ${tabla} LIMIT 1`);
          await cliente.query('BEGIN');
          let conContexto: DatabaseError | null = null;
          try {
            await cliente.query("SELECT set_config('app.empresa_id', '1', true)");
            await cliente.query(`SELECT * FROM ${tabla} LIMIT 1`);
          } catch (error) {
            conContexto = error as DatabaseError;
          } finally {
            await cliente.query('ROLLBACK');
          }
          return { sinContexto: sinContexto.code, conContexto: conContexto?.code };
        });

        expect(errores).toEqual({
          sinContexto: PRIVILEGIO_INSUFICIENTE,
          conContexto: PRIVILEGIO_INSUFICIENTE,
        });
      },
    );

    it('volver a ejecutar la preparación de roles deja los mismos privilegios en los cuatro roles', async function () {
      const roles = [rolMigraciones, rolApp, rolPlataforma, rolOperadoresAdmin];
      const antes = await privilegiosDe(roles);

      reaplicarPrivilegios(3);
      const despues = await privilegiosDe(roles);

      expect(despues).toEqual(antes);
      expect(
        despues.filter(function (fila) {
          return fila.rol === rolOperadoresAdmin;
        }),
      ).toHaveLength(22);
      expect(
        despues.filter(function (fila) {
          return fila.rol === rolPlataforma;
        }),
      ).toHaveLength(107);
    }, 30_000);
  });
});
