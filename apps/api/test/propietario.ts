import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from './../src/generated/prisma/client';

const MENSAJE_SIN_PROPIETARIO =
  'Las pruebas e2e necesitan DATABASE_URL_MIGRACIONES con el rol propietario de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';

let cliente: PrismaClient | null = null;
let pool: pg.Pool | null = null;

function urlPropietario(): string {
  const url = process.env.DATABASE_URL_MIGRACIONES;
  if (!url) {
    throw new Error(MENSAJE_SIN_PROPIETARIO);
  }
  return url;
}

export function clientePropietario(): PrismaClient {
  cliente ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: urlPropietario() }) });
  return cliente;
}

export function poolPropietario(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: urlPropietario() });
  return pool;
}

export async function cerrarPropietario(): Promise<void> {
  if (cliente) {
    await cliente.$disconnect();
    cliente = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}
