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

export async function revertirContraccionRoles(cliente: PoolClient): Promise<void> {
  await cliente.query(sqlReversionContraccionRoles());
}
