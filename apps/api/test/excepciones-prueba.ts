import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PrismaService } from './../src/prisma/prisma.service';
import { clientePropietario } from './propietario';

const MIGRACION = join(
  __dirname,
  '..',
  'prisma',
  'migrations',
  '20261123120000_excepciones_pago',
  'migration.sql',
);
const INICIO = '-- inicio carga historica';
const FIN = '-- fin carga historica';

export function sqlCargaHistorica(): string {
  const contenido = readFileSync(MIGRACION, 'utf8');
  const inicio = contenido.indexOf(INICIO);
  const fin = contenido.indexOf(FIN);
  if (inicio < 0 || fin < inicio) {
    throw new Error('No se encontró el bloque de carga histórica en la migración');
  }
  return contenido
    .slice(inicio + INICIO.length, fin)
    .trim()
    .replace(/;$/, '');
}

export async function cargarExcepcionesHistoricas(prisma: PrismaService): Promise<number> {
  return prisma.$executeRawUnsafe(sqlCargaHistorica());
}

export async function limpiarExcepciones(): Promise<void> {
  await clientePropietario().$executeRawUnsafe(
    'TRUNCATE TABLE "reembolsos_pago", "excepciones_pago_eventos", "excepciones_pago"',
  );
}
