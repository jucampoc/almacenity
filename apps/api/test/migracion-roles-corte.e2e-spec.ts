import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { calcularPermisosDeRol, type ClaseUsuario } from '@almacenity/tipos';
import {
  permisosEfectivosAnteriores,
  type AjusteAnterior,
  type RolAnterior,
} from './../prisma/modelo-anterior-roles';
import {
  revertirContraccionRoles,
  sinPermisosPosteriores,
} from './aislamiento/estado-anterior-roles';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { enTransaccionSqlRevertida, insertar, intentar } from './aislamiento/sql-revertido';

const DIRECTORIO = join(__dirname, '..', 'prisma', 'migrations');
const PREFIJO_TELEFONO = '3990057';

function sql(migracion: string): string {
  return readFileSync(join(DIRECTORIO, migracion, 'migration.sql'), 'utf8');
}

function triggerDeTransicion(): string {
  const fase24 = sql('20261207120000_roles_por_empresa');
  const inicio = fase24.indexOf('CREATE FUNCTION "usuarios_clase_desde_rol"');
  const fin = fase24.indexOf('-- La clase desarrollador solo la pone o la quita la plataforma');
  return fase24.slice(inicio, fin);
}

function ordenados(lista: readonly string[]): string[] {
  return [...lista].sort();
}

describe('Migración del corte a los roles por empresa (e2e)', function () {
  let secuencia = 0;

  async function crearUsuario(
    cliente: PoolClient,
    rol: RolAnterior,
    ajustes: [string, 'concedido' | 'quitado'][] = [],
  ): Promise<number> {
    secuencia++;
    const usuario = await insertar(cliente, 'usuarios', {
      empresa_id: EMPRESA_INICIAL_ID,
      nombre: `Corte roles ${secuencia}`,
      telefono: `${PREFIJO_TELEFONO}${String(secuencia).padStart(3, '0')}`,
      contrasena_hash: 'hash',
      rol,
    });
    for (const [permiso, tipo] of ajustes) {
      await insertar(cliente, 'usuario_permisos', {
        empresa_id: EMPRESA_INICIAL_ID,
        usuario_id: usuario.id,
        permiso,
        tipo,
        asignado_por: usuario.id,
      });
    }
    return usuario.id;
  }

  async function rolPredeterminado(
    cliente: PoolClient,
    rol: RolAnterior,
  ): Promise<{ id: number; nombre: string }> {
    const { rows } = await cliente.query<{ id: number; nombre: string }>(
      `SELECT "id", "nombre" FROM "roles" WHERE "empresa_id" = $1 AND "predeterminado" AND "rol_origen" = $2`,
      [EMPRESA_INICIAL_ID, rol],
    );
    return rows[0];
  }

  async function crearDerivado(
    cliente: PoolClient,
    rol: RolAnterior,
    nombre: string,
    permisos: string[],
  ): Promise<number> {
    const fila = await insertar(cliente, 'roles', {
      empresa_id: EMPRESA_INICIAL_ID,
      nombre,
      clase: 'empleado',
      rol_origen: rol,
    });
    for (const permiso of permisos) {
      await insertar(cliente, 'rol_permisos', {
        empresa_id: EMPRESA_INICIAL_ID,
        rol_id: fila.id,
        permiso,
      });
    }
    return fila.id;
  }

  async function estadoAnterior(cliente: PoolClient) {
    const { rows } = await cliente.query<{
      id: number;
      rol: RolAnterior;
      ajustes: AjusteAnterior[];
    }>(
      `SELECT u."id", u."rol"::text AS "rol",
         coalesce(json_agg(json_build_object('permiso', p."permiso", 'tipo', p."tipo"))
           FILTER (WHERE p."id" IS NOT NULL), '[]'::json) AS "ajustes"
       FROM "usuarios" u LEFT JOIN "usuario_permisos" p ON p."usuario_id" = u."id"
       GROUP BY u."id"`,
    );
    return rows;
  }

  async function estadoPosterior(cliente: PoolClient) {
    const { rows } = await cliente.query<{
      id: number;
      clase: ClaseUsuario;
      rol_id: number | null;
      nombre: string | null;
      permisos: string[];
    }>(
      `SELECT u."id", u."clase"::text AS "clase", u."rol_id", r."nombre",
         coalesce(array_agg(rp."permiso") FILTER (WHERE rp."id" IS NOT NULL), '{}') AS "permisos"
       FROM "usuarios" u
       LEFT JOIN "roles" r ON r."id" = u."rol_id"
       LEFT JOIN "rol_permisos" rp ON rp."rol_id" = r."id"
       GROUP BY u."id", r."id"`,
    );
    return new Map(
      rows.map(function (fila) {
        return [fila.id, fila];
      }),
    );
  }

  async function existeTrigger(cliente: PoolClient): Promise<boolean> {
    const { rows } = await cliente.query(
      `SELECT 1 FROM pg_trigger WHERE tgname = 'usuarios_clase_desde_rol'`,
    );
    return rows.length > 0;
  }

  it('la verificación previa va antes de cualquier cambio y el trigger se retira al final', function () {
    const texto = sql('20261208120000_roles_corte');
    const verificacion = texto.indexOf('migracion_roles_requiere_resolucion');

    expect(verificacion).toBeGreaterThan(0);
    expect(verificacion).toBeLessThan(texto.indexOf('INSERT INTO "roles"'));
    expect(verificacion).toBeLessThan(texto.indexOf('UPDATE "usuarios"'));
    expect(verificacion).toBeLessThan(texto.indexOf('DROP TRIGGER "usuarios_clase_desde_rol"'));
  });

  it('vuelve a derivar los roles conservando los permisos efectivos y retira el trigger', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      await revertirContraccionRoles(cliente);
      await cliente.query(triggerDeTransicion());
      const encargadaDerivada = await crearDerivado(
        cliente,
        'encargada',
        'Encargada (personalizado 1)',
        permisosEfectivosAnteriores('encargada', [
          { permiso: 'reportes.ver', tipo: 'concedido' },
          { permiso: 'auditoria.ver', tipo: 'concedido' },
          { permiso: 'alertas.ver', tipo: 'quitado' },
        ]),
      );
      const combinacionEmpacador: [string, 'concedido' | 'quitado'][] = [
        ['reportes.ver', 'concedido'],
        ['auditoria.ver', 'concedido'],
        ['costos.ver', 'concedido'],
      ];
      const empacador1 = await crearUsuario(cliente, 'empacador', combinacionEmpacador);
      const empacador2 = await crearUsuario(cliente, 'empacador', combinacionEmpacador);
      const encargadaReutiliza = await crearUsuario(cliente, 'encargada', [
        ['reportes.ver', 'concedido'],
        ['auditoria.ver', 'concedido'],
        ['alertas.ver', 'quitado'],
      ]);
      const encargadaNueva = await crearUsuario(cliente, 'encargada', [
        ['facturas.anular', 'quitado'],
        ['auditoria.ver', 'concedido'],
        ['movimientos.registrar', 'quitado'],
      ]);
      const volvioAlPredeterminado = await crearUsuario(cliente, 'distribuidor');
      const derivadoAntiguo = await crearDerivado(
        cliente,
        'distribuidor',
        'Distribuidor (personalizado 1)',
        ['cobros.registrar'],
      );
      await cliente.query('UPDATE "usuarios" SET "rol_id" = $1 WHERE "id" = $2', [
        derivadoAntiguo,
        volvioAlPredeterminado,
      ]);
      const cambioDeRol = await crearUsuario(cliente, 'empacador');
      await cliente.query(`UPDATE "usuarios" SET "rol" = 'encargada' WHERE "id" = $1`, [
        cambioDeRol,
      ]);
      const antes = await estadoAnterior(cliente);
      const { rows: maximo } = await cliente.query<{ id: number }>(
        'SELECT max("id")::int AS "id" FROM "roles"',
      );
      const ultimoRolAnterior = maximo[0].id;

      await cliente.query(sql('20261208120000_roles_corte'));

      const despues = await estadoPosterior(cliente);
      for (const usuario of antes) {
        const fila = despues.get(usuario.id) as { clase: ClaseUsuario; permisos: string[] };
        expect([
          usuario.id,
          ordenados(sinPermisosPosteriores(calcularPermisosDeRol(fila.clase, fila.permisos))),
        ]).toEqual([
          usuario.id,
          ordenados(
            sinPermisosPosteriores(permisosEfectivosAnteriores(usuario.rol, usuario.ajustes)),
          ),
        ]);
      }
      expect(despues.get(empacador1)?.nombre).toMatch(/^Empacador \(personalizado \d+\)$/);
      expect(despues.get(empacador1)?.rol_id).toBeGreaterThan(ultimoRolAnterior);
      expect(despues.get(empacador2)?.rol_id).toBe(despues.get(empacador1)?.rol_id);
      expect(despues.get(encargadaReutiliza)?.rol_id).toBe(encargadaDerivada);
      expect(despues.get(encargadaNueva)?.nombre).toMatch(/^Encargada \(personalizado \d+\)$/);
      expect(despues.get(encargadaNueva)?.nombre).not.toBe('Encargada (personalizado 1)');
      expect(despues.get(encargadaNueva)?.rol_id).toBeGreaterThan(ultimoRolAnterior);
      expect(despues.get(volvioAlPredeterminado)?.rol_id).toBe(
        (await rolPredeterminado(cliente, 'distribuidor')).id,
      );
      expect(despues.get(cambioDeRol)?.rol_id).toBe(
        (await rolPredeterminado(cliente, 'encargada')).id,
      );
      expect(await existeTrigger(cliente)).toBe(false);
      const { rows: historial } = await cliente.query<{ cantidad: number }>(
        `SELECT count(*)::int AS "cantidad" FROM "roles_historial"
         WHERE "rol_id" = $1 AND "accion" = 'creado' AND "por_plataforma"`,
        [despues.get(empacador1)?.rol_id],
      );
      expect(historial[0].cantidad).toBe(1);
    });
  });

  it.each([
    ['cliente_con_ajustes', 'cliente', [['mis_pedidos.ver', 'concedido']]],
    ['rol_protegido_distinto', 'dueno', [['reportes.ver', 'quitado']]],
    ['empleado_con_permiso_de_dueno', 'empacador', [['usuarios.gestionar', 'concedido']]],
  ] as const)('con un bloqueo %s se detiene sin cambiar nada', async function (tipo, rol, ajustes) {
    await enTransaccionSqlRevertida(async function (cliente) {
      await revertirContraccionRoles(cliente);
      await cliente.query(triggerDeTransicion());
      const bloqueado = await crearUsuario(
        cliente,
        rol,
        ajustes.map(function ([permiso, estado]) {
          return [permiso, estado] as [string, 'concedido' | 'quitado'];
        }),
      );
      const { rows: antes } = await cliente.query<{ huella: string }>(
        `SELECT md5(string_agg(to_jsonb(u)::text, '|' ORDER BY u."id")) AS "huella" FROM "usuarios" u`,
      );
      const { rows: rolesAntes } = await cliente.query<{ cantidad: number }>(
        'SELECT count(*)::int AS "cantidad" FROM "roles"',
      );

      const error = await intentar(cliente, function () {
        return cliente.query(sql('20261208120000_roles_corte'));
      });

      expect(error?.code).toBe('23514');
      expect(error?.message).toContain(`usuario ${bloqueado} (${tipo})`);
      const { rows: despues } = await cliente.query<{ huella: string }>(
        `SELECT md5(string_agg(to_jsonb(u)::text, '|' ORDER BY u."id")) AS "huella" FROM "usuarios" u`,
      );
      const { rows: rolesDespues } = await cliente.query<{ cantidad: number }>(
        'SELECT count(*)::int AS "cantidad" FROM "roles"',
      );
      expect(despues).toEqual(antes);
      expect(rolesDespues).toEqual(rolesAntes);
      expect(await existeTrigger(cliente)).toBe(true);
    });
  });
});
