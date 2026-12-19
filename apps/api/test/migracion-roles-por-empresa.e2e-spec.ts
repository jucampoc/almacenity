import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { CATALOGO_PERMISOS, PERMISOS, PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import {
  EXCLUSIVOS_ANTERIORES,
  permisosEfectivosAnteriores,
  type AjusteAnterior,
  type RolAnterior,
} from './../prisma/modelo-anterior-roles';
import {
  revertirContraccionRoles,
  sinPermisosPosteriores,
} from './aislamiento/estado-anterior-roles';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { clasificar, type UsuarioConAjustes } from './../prisma/verificacion-roles';
import { enTransaccionSqlRevertida, insertar, intentar } from './aislamiento/sql-revertido';

const MIGRACION = '20261207120000_roles_por_empresa';
const PREFIJO_TELEFONO = '3990053';

const ESTADO_ANTERIOR = [
  'DROP TRIGGER "usuarios_activacion" ON "usuarios"',
  'DROP TRIGGER "usuarios_limite_plan_alta" ON "usuarios"',
  'DROP TRIGGER "usuarios_limite_plan_cambio" ON "usuarios"',
  'DROP TRIGGER "empresas_crear_roles" ON "empresas"',
  'DROP TRIGGER IF EXISTS "usuarios_clase_desde_rol" ON "usuarios"',
  'DROP TRIGGER "usuarios_proteger_desarrollador" ON "usuarios"',
  'ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_rol_segun_clase_check"',
  'ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_rol_id_fkey"',
  'ALTER TABLE "usuarios" DROP COLUMN "rol_id", DROP COLUMN "clase"',
  'DROP TABLE "roles_historial", "rol_permisos", "roles"',
  'DROP FUNCTION "empresas_crear_roles"(), "usuarios_proteger_desarrollador"(), "roles_proteger"(), "rol_permisos_validar"(), "roles_crear_predeterminados"(integer), "roles_permisos_predeterminados"(), "es_rol_de_plataforma"()',
  'DROP FUNCTION IF EXISTS "usuarios_clase_desde_rol"()',
  'DROP TYPE "accion_rol", "clase_usuario"',
];

const ROLES_PREDETERMINADOS = [
  { nombre: 'Dueño', clase: 'dueno', rol: 'dueno', protegido: true },
  { nombre: 'Encargada', clase: 'empleado', rol: 'encargada', protegido: false },
  { nombre: 'Empacador', clase: 'empleado', rol: 'empacador', protegido: false },
  { nombre: 'Distribuidor', clase: 'empleado', rol: 'distribuidor', protegido: false },
  { nombre: 'Cliente', clase: 'cliente', rol: 'cliente', protegido: true },
] as const;

function sqlMigracion(): string {
  return readFileSync(
    join(__dirname, '..', 'prisma', 'migrations', MIGRACION, 'migration.sql'),
    'utf8',
  );
}

function ordenados(lista: readonly string[]): string[] {
  return [...lista].sort();
}

interface UsuarioPrueba {
  id: number;
  empresaId: number;
  rol: RolAnterior;
}

describe('Migración de roles por empresa (e2e)', function () {
  let secuencia = 0;

  async function reconstruirEstadoAnterior(cliente: PoolClient): Promise<void> {
    await revertirContraccionRoles(cliente);
    for (const sentencia of ESTADO_ANTERIOR) {
      await cliente.query(sentencia);
    }
  }

  async function crearEmpresa(cliente: PoolClient, sufijo: string): Promise<number> {
    const { rows } = await cliente.query<{ id: number }>(
      `INSERT INTO "empresas" ("nombre", "identificador", "actualizado_en")
       VALUES ($1, $2, now()) RETURNING "id"`,
      [`Empresa migración roles ${sufijo}`, `migracion-roles-${sufijo}`],
    );
    return rows[0].id;
  }

  async function crearUsuario(
    cliente: PoolClient,
    rol: RolAnterior,
    ajustes: [string, 'concedido' | 'quitado'][],
    empresaId = EMPRESA_INICIAL_ID,
    activo = true,
  ): Promise<UsuarioPrueba> {
    secuencia++;
    const usuario = await insertar(cliente, 'usuarios', {
      empresa_id: empresaId,
      nombre: `Migración roles ${secuencia}`,
      telefono: `${PREFIJO_TELEFONO}${String(secuencia).padStart(3, '0')}`,
      contrasena_hash: 'hash',
      rol,
      activo,
    });
    for (const [permiso, tipo] of ajustes) {
      await insertar(cliente, 'usuario_permisos', {
        empresa_id: empresaId,
        usuario_id: usuario.id,
        permiso,
        tipo,
        asignado_por: usuario.id,
      });
    }
    return { id: usuario.id, empresaId, rol };
  }

  async function usuariosConAjustes(cliente: PoolClient): Promise<UsuarioConAjustes[]> {
    const { rows } = await cliente.query<{
      id: number;
      empresa_id: number;
      rol: string;
      activo: boolean;
      ajustes: AjusteAnterior[];
    }>(
      `SELECT u."id", u."empresa_id", u."rol"::text AS "rol", u."activo",
         coalesce(json_agg(json_build_object('permiso', p."permiso", 'tipo', p."tipo"))
           FILTER (WHERE p."id" IS NOT NULL), '[]'::json) AS "ajustes"
       FROM "usuarios" u LEFT JOIN "usuario_permisos" p ON p."usuario_id" = u."id"
       GROUP BY u."id" ORDER BY u."id"`,
    );
    return rows.map(function (fila) {
      return {
        empresaId: fila.empresa_id,
        usuarioId: fila.id,
        rol: fila.rol,
        activo: fila.activo,
        ajustes: fila.ajustes,
      };
    });
  }

  async function permisosEfectivosDespues(cliente: PoolClient): Promise<Map<number, string[]>> {
    const { rows } = await cliente.query<{ id: number; clase: string; permisos: string[] }>(
      `SELECT u."id", u."clase"::text AS "clase",
         coalesce(array_agg(rp."permiso") FILTER (WHERE rp."id" IS NOT NULL), '{}') AS "permisos"
       FROM "usuarios" u
       LEFT JOIN "rol_permisos" rp ON rp."rol_id" = u."rol_id" AND rp."empresa_id" = u."empresa_id"
       GROUP BY u."id"`,
    );
    return new Map(
      rows.map(function (fila) {
        return [
          fila.id,
          ordenados(
            fila.clase === 'desarrollador' ? sinPermisosPosteriores(PERMISOS) : fila.permisos,
          ),
        ];
      }),
    );
  }

  async function huella(cliente: PoolClient, consulta: string): Promise<string> {
    const { rows } = await cliente.query<{ huella: string }>(
      `SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS "huella" FROM (${consulta}) t`,
    );
    return rows[0].huella;
  }

  const USUARIOS_SIN_ROLES = `SELECT to_jsonb(u) - 'clase' - 'rol_id' - 'version_credencial' FROM "usuarios" u`;
  const AJUSTES = 'SELECT to_jsonb(p) FROM "usuario_permisos" p';
  const HISTORIAL_AJUSTES = 'SELECT to_jsonb(h) FROM "usuario_permisos_historial" h';

  async function existeTabla(cliente: PoolClient, tabla: string): Promise<boolean> {
    const { rows } = await cliente.query<{ existe: boolean }>(
      'SELECT to_regclass($1) IS NOT NULL AS "existe"',
      [`public.${tabla}`],
    );
    return rows[0].existe;
  }

  it('la verificación previa es lo primero que ejecuta, antes de cualquier cambio persistente', function () {
    const sql = sqlMigracion();
    const verificacion = sql.indexOf('migracion_roles_requiere_resolucion');
    const primerCambio = Math.min(
      ...['CREATE TYPE', 'ALTER TABLE', 'CREATE FUNCTION', 'UPDATE "usuarios"'].map(
        function (sentencia) {
          return sql.indexOf(sentencia);
        },
      ),
    );

    expect(verificacion).toBeGreaterThan(0);
    expect(verificacion).toBeLessThan(primerCambio);
    expect(sql.slice(0, primerCambio)).not.toMatch(
      /\b(UPDATE|DELETE FROM|ALTER TABLE|DROP TABLE)\b/,
    );
  });

  it('el catálogo copiado en la migración coincide con el del código', function () {
    const sql = sqlMigracion();
    const bloque = sql.slice(
      sql.indexOf('INSERT INTO "migracion_roles_catalogo"'),
      sql.indexOf('CREATE TEMP TABLE "migracion_roles_por_defecto"'),
    );
    const copiado = [...bloque.matchAll(/\('([a-z_.]+)', (NULL|'[a-z]+'), '([a-z]+)'\)/g)].map(
      function (coincidencia) {
        return [
          coincidencia[1],
          coincidencia[2] === 'NULL' ? null : coincidencia[2].slice(1, -1),
          coincidencia[3],
        ];
      },
    );

    expect(copiado).toEqual(
      CATALOGO_PERMISOS.filter(function (definicion) {
        return sinPermisosPosteriores([definicion.codigo]).length > 0;
      }).map(function (definicion) {
        return [
          definicion.codigo,
          EXCLUSIVOS_ANTERIORES[definicion.codigo] ?? null,
          definicion.ambito,
        ];
      }),
    );
  });

  it('crea los roles predeterminados con los permisos actuales en cada empresa', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      await reconstruirEstadoAnterior(cliente);
      const empresaB = await crearEmpresa(cliente, 'predeterminados');

      await cliente.query(sqlMigracion());

      for (const empresaId of [EMPRESA_INICIAL_ID, empresaB]) {
        const { rows } = await cliente.query<{
          nombre: string;
          clase: string;
          rol_origen: string;
          protegido: boolean;
          predeterminado: boolean;
          permisos: string[];
        }>(
          `SELECT r."nombre", r."clase"::text AS "clase", r."rol_origen"::text AS "rol_origen",
             r."protegido", r."predeterminado",
             array_agg(rp."permiso" ORDER BY rp."permiso") AS "permisos"
           FROM "roles" r JOIN "rol_permisos" rp ON rp."rol_id" = r."id"
           WHERE r."empresa_id" = $1 AND r."predeterminado"
           GROUP BY r."id" ORDER BY r."id"`,
          [empresaId],
        );
        expect(
          rows.map(function (fila) {
            return {
              nombre: fila.nombre,
              clase: fila.clase,
              rol: fila.rol_origen,
              protegido: fila.protegido,
            };
          }),
        ).toEqual(ROLES_PREDETERMINADOS);
        for (const fila of rows) {
          expect(ordenados(fila.permisos)).toEqual(
            ordenados(
              sinPermisosPosteriores(
                PERMISOS_ROL_PREDETERMINADO[
                  fila.rol_origen as Exclude<RolAnterior, 'desarrollador'>
                ],
              ),
            ),
          );
        }
      }
      const { rows: historial } = await cliente.query<{ sin_autor: boolean }>(
        `SELECT bool_and("por_plataforma" AND "realizado_por" IS NULL) AS "sin_autor"
         FROM "roles_historial"`,
      );
      expect(historial[0].sin_autor).toBe(true);
    });
  });

  it('conserva los permisos efectivos de cada usuario y agrupa los roles derivados', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      await reconstruirEstadoAnterior(cliente);
      const empresaB = await crearEmpresa(cliente, 'derivados');
      const empacador1 = await crearUsuario(cliente, 'empacador', [['reportes.ver', 'concedido']]);
      const empacador2 = await crearUsuario(cliente, 'empacador', [['reportes.ver', 'concedido']]);
      const empacador3 = await crearUsuario(cliente, 'empacador', [
        ['reportes.ver', 'concedido'],
        ['empaque.gestionar', 'quitado'],
      ]);
      const encargada = await crearUsuario(cliente, 'encargada', [['facturas.anular', 'quitado']]);
      const encargadaSinEfecto = await crearUsuario(cliente, 'encargada', [
        ['productos.ver', 'concedido'],
      ]);
      const duenoSinEfecto = await crearUsuario(cliente, 'dueno', [['reportes.ver', 'concedido']]);
      const desarrollador = await crearUsuario(cliente, 'desarrollador', [
        ['costos.ver', 'quitado'],
      ]);
      const distribuidorInactivo = await crearUsuario(
        cliente,
        'distribuidor',
        [['auditoria.ver', 'concedido']],
        EMPRESA_INICIAL_ID,
        false,
      );
      const distribuidorDesconocido = await crearUsuario(cliente, 'distribuidor', [
        ['codigo.inexistente', 'concedido'],
      ]);
      const empacadorB = await crearUsuario(
        cliente,
        'empacador',
        [['reportes.ver', 'concedido']],
        empresaB,
      );
      const antes = await usuariosConAjustes(cliente);
      const huellaUsuarios = await huella(cliente, USUARIOS_SIN_ROLES);
      const huellaAjustes = await huella(cliente, AJUSTES);
      const huellaHistorial = await huella(cliente, HISTORIAL_AJUSTES);

      await cliente.query(sqlMigracion());

      const despues = await permisosEfectivosDespues(cliente);
      for (const usuario of antes) {
        expect([usuario.usuarioId, despues.get(usuario.usuarioId)]).toEqual([
          usuario.usuarioId,
          ordenados(
            sinPermisosPosteriores(
              permisosEfectivosAnteriores(usuario.rol as RolAnterior, usuario.ajustes),
            ),
          ),
        ]);
      }
      expect(await huella(cliente, USUARIOS_SIN_ROLES)).toBe(huellaUsuarios);
      expect(await huella(cliente, AJUSTES)).toBe(huellaAjustes);
      expect(await huella(cliente, HISTORIAL_AJUSTES)).toBe(huellaHistorial);

      const { rows } = await cliente.query<{
        id: number;
        clase: string;
        rol_id: number | null;
        nombre: string | null;
        predeterminado: boolean | null;
      }>(
        `SELECT u."id", u."clase"::text AS "clase", u."rol_id", r."nombre", r."predeterminado"
         FROM "usuarios" u LEFT JOIN "roles" r ON r."id" = u."rol_id"
         WHERE u."id" = ANY ($1::int[])`,
        [
          [
            empacador1,
            empacador2,
            empacador3,
            encargada,
            encargadaSinEfecto,
            duenoSinEfecto,
            desarrollador,
            distribuidorInactivo,
            distribuidorDesconocido,
            empacadorB,
          ].map(function (usuario) {
            return usuario.id;
          }),
        ],
      );
      const por = new Map(
        rows.map(function (fila) {
          return [fila.id, fila];
        }),
      );
      expect(por.get(empacador1.id)?.nombre).toBe('Empacador (personalizado 1)');
      expect(por.get(empacador2.id)?.rol_id).toBe(por.get(empacador1.id)?.rol_id);
      expect(por.get(empacador3.id)?.nombre).toBe('Empacador (personalizado 2)');
      expect(por.get(encargada.id)?.nombre).toBe('Encargada (personalizado 1)');
      expect(por.get(distribuidorInactivo.id)?.nombre).toBe('Distribuidor (personalizado 1)');
      expect(por.get(empacadorB.id)?.nombre).toBe('Empacador (personalizado 1)');
      expect(por.get(empacadorB.id)?.rol_id).not.toBe(por.get(empacador1.id)?.rol_id);
      for (const usuario of [encargadaSinEfecto, duenoSinEfecto, distribuidorDesconocido]) {
        expect(por.get(usuario.id)?.predeterminado).toBe(true);
      }
      expect(por.get(duenoSinEfecto.id)).toMatchObject({ clase: 'dueno', nombre: 'Dueño' });
      expect(por.get(desarrollador.id)).toMatchObject({ clase: 'desarrollador', rol_id: null });

      const { rows: derivados } = await cliente.query<{
        nombre: string;
        clase: string;
        protegido: boolean;
        creados: number;
      }>(
        `SELECT r."nombre", r."clase"::text AS "clase", r."protegido",
           (SELECT count(*)::int FROM "roles_historial" h
            WHERE h."rol_id" = r."id" AND h."accion" = 'creado' AND h."por_plataforma") AS "creados"
         FROM "roles" r WHERE NOT r."predeterminado" ORDER BY r."id"`,
      );
      expect(derivados).toHaveLength(5);
      for (const derivado of derivados) {
        expect(derivado).toMatchObject({ clase: 'empleado', protegido: false, creados: 1 });
      }
    });
  });

  it.each([
    ['dueno_con_ajustes', 'dueno', [['reportes.ver', 'quitado']]],
    ['cliente_con_ajustes', 'cliente', [['mis_pedidos.ver', 'concedido']]],
    ['empleado_con_permiso_de_dueno', 'encargada', [['usuarios.gestionar', 'concedido']]],
  ] as const)(
    'con un bloqueo %s se detiene sin cambiar nada y coincide con la verificación previa',
    async function (tipo, rol, ajustes) {
      await enTransaccionSqlRevertida(async function (cliente) {
        await reconstruirEstadoAnterior(cliente);
        const bloqueado = await crearUsuario(
          cliente,
          rol,
          ajustes.map(function ([permiso, estado]) {
            return [permiso, estado] as [string, 'concedido' | 'quitado'];
          }),
        );
        const sano = await crearUsuario(cliente, 'empacador', [['reportes.ver', 'concedido']]);
        const verificacion = clasificar(await usuariosConAjustes(cliente), {
          empresas: 1,
          usuarios: 1,
        });
        const huellaUsuarios = await huella(cliente, 'SELECT to_jsonb(u) FROM "usuarios" u');
        const huellaAjustes = await huella(cliente, AJUSTES);

        const error = await intentar(cliente, function () {
          return cliente.query(sqlMigracion());
        });

        expect(error?.code).toBe('23514');
        expect(error?.message).toContain('migracion_roles_requiere_resolucion');
        expect(error?.message).toContain(`usuario ${bloqueado.id} (${tipo})`);
        expect(error?.message).not.toContain(`usuario ${sano.id} `);
        expect(error?.message).not.toContain(PREFIJO_TELEFONO);
        expect(
          verificacion.bloqueos.map(function (bloqueo) {
            return [bloqueo.usuarioId, bloqueo.tipo];
          }),
        ).toEqual([[bloqueado.id, tipo]]);
        for (const tabla of ['roles', 'rol_permisos', 'roles_historial']) {
          expect(await existeTabla(cliente, tabla)).toBe(false);
        }
        const { rows: columnas } = await cliente.query(
          `SELECT 1 FROM information_schema.columns
           WHERE table_name = 'usuarios' AND column_name IN ('clase', 'rol_id')`,
        );
        expect(columnas).toEqual([]);
        expect(await huella(cliente, 'SELECT to_jsonb(u) FROM "usuarios" u')).toBe(huellaUsuarios);
        expect(await huella(cliente, AJUSTES)).toBe(huellaAjustes);
      });
    },
  );

  it('sin bloqueos, la verificación previa de la migración y roles:verificar coinciden', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      await reconstruirEstadoAnterior(cliente);
      await crearUsuario(cliente, 'empacador', [['reportes.ver', 'concedido']]);
      await crearUsuario(cliente, 'dueno', [['reportes.ver', 'concedido']]);

      const verificacion = clasificar(await usuariosConAjustes(cliente), {
        empresas: 1,
        usuarios: 1,
      });
      const error = await intentar(cliente, function () {
        return cliente.query(sqlMigracion());
      });

      expect(verificacion.bloqueos).toEqual([]);
      expect(error).toBeNull();
    });
  });
});
