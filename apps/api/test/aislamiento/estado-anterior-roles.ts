import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PoolClient } from 'pg';

export const MIGRACION_CONTRACCION_ROLES = '20261209120000_roles_contraccion';

export function sqlReversionContraccionRoles(): string {
  return readFileSync(
    join(__dirname, '..', '..', 'prisma', 'reversiones', `${MIGRACION_CONTRACCION_ROLES}.sql`),
    'utf8',
  );
}

export const ROLES_POSTERIORES_A_LA_CONTRACCION = ['empleado', 'administrador_tienda'];
export const PERMISOS_POSTERIORES_A_LA_CONTRACCION = ['empleados.gestionar', 'clientes.gestionar'];

export function sinPermisosPosteriores(permisos: readonly string[]): string[] {
  return permisos.filter(function (permiso) {
    return !PERMISOS_POSTERIORES_A_LA_CONTRACCION.includes(permiso);
  });
}

export async function retirarRolesPosterioresALaContraccion(cliente: PoolClient): Promise<void> {
  const parametros = [ROLES_POSTERIORES_A_LA_CONTRACCION, PERMISOS_POSTERIORES_A_LA_CONTRACCION];
  await cliente.query('ALTER TABLE "roles_historial" DISABLE TRIGGER "roles_historial_inmutable"');
  await cliente.query('ALTER TABLE "rol_permisos" DISABLE TRIGGER "rol_permisos_validar"');
  await cliente.query('ALTER TABLE "roles" DISABLE TRIGGER "roles_proteger"');
  await cliente.query(
    `DELETE FROM "roles_historial"
     WHERE "permiso" = ANY($2::text[])
        OR "rol_id" IN (SELECT "id" FROM "roles" WHERE "rol_origen" = ANY($1::text[]))`,
    parametros,
  );
  await cliente.query(
    `DELETE FROM "rol_permisos"
     WHERE "permiso" = ANY($2::text[])
        OR "rol_id" IN (SELECT "id" FROM "roles" WHERE "rol_origen" = ANY($1::text[]))`,
    parametros,
  );
  await cliente.query('DELETE FROM "roles" WHERE "rol_origen" = ANY($1::text[])', [
    ROLES_POSTERIORES_A_LA_CONTRACCION,
  ]);
  await cliente.query('ALTER TABLE "roles" ENABLE TRIGGER "roles_proteger"');
  await cliente.query('ALTER TABLE "rol_permisos" ENABLE TRIGGER "rol_permisos_validar"');
  await cliente.query('ALTER TABLE "roles_historial" ENABLE TRIGGER "roles_historial_inmutable"');
}

export async function revertirContraccionRoles(cliente: PoolClient): Promise<void> {
  await retirarRolesPosterioresALaContraccion(cliente);
  await cliente.query(sqlReversionContraccionRoles());
}
