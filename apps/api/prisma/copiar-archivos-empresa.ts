import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { resolve } from 'node:path';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';
import { PrismaClient } from '../src/generated/prisma/client';
import { copiarArchivosEmpresa, type ModoCopia } from './copia-archivos-empresa';

const MODOS: Record<string, ModoCopia> = {
  '--verificar': 'verificar',
  '--revertir': 'revertir',
};
const MENSAJE_SIN_URL =
  'Define DATABASE_URL_MIGRACIONES con el rol propietario de la base para copiar los archivos.';

function leerModo(argumentos: string[]): ModoCopia {
  if (argumentos.length === 0) {
    return 'copiar';
  }
  const modo = argumentos.length === 1 ? MODOS[argumentos[0]] : undefined;
  if (!modo) {
    throw new Error('Uso: copiar-archivos-empresa [--verificar | --revertir]');
  }
  return modo;
}

async function principal(): Promise<void> {
  const modo = leerModo(process.argv.slice(2));
  if ((process.env.ALMACENAMIENTO || 'local') !== 'local') {
    throw new Error('Esta copia solo sirve con las fotos en disco (ALMACENAMIENTO="local").');
  }
  const url = process.env.DATABASE_URL_MIGRACIONES;
  if (!url) {
    throw new Error(MENSAJE_SIN_URL);
  }
  const directorio = process.env.ALMACENAMIENTO_DIRECTORIO
    ? resolve(process.env.ALMACENAMIENTO_DIRECTORIO)
    : resolve(__dirname, '..', 'almacenamiento');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const resultado = await copiarArchivosEmpresa(prisma, directorio, EMPRESA_INICIAL_ID, modo);
    console.log(JSON.stringify({ ...resultado, directorio }, null, 2));
    if (resultado.problemas.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

principal().catch(function (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
