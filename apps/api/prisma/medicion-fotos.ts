import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { analizarClave } from '../src/comun/almacenamiento/claves-archivos';
import type { PrismaClient } from '../src/generated/prisma/client';

const PREFIJO_URL = '/api/archivos/';

export interface MedicionEmpresa {
  empresaId: number;
  fotosProductos: number;
  fotosDevoluciones: number;
  bytesReales: number;
  bytesGuardados: number;
  sinTamano: number;
  conDiferencia: number;
  sinMedir: number;
  tamanosGuardados: number;
}

interface FilaFoto {
  tabla: 'producto_fotos' | 'devolucion_fotos';
  id: number;
  empresaId: number;
  urls: string[];
  bytes: number | null;
}

async function tamanoDe(directorio: string, url: string): Promise<number | null> {
  const clave = url.startsWith(PREFIJO_URL) ? analizarClave(url.slice(PREFIJO_URL.length)) : null;
  if (!clave) {
    return null;
  }
  try {
    const archivo = await stat(join(directorio, clave.clave));
    return archivo.isFile() ? archivo.size : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function tamanoTotal(directorio: string, urls: string[]): Promise<number | null> {
  let total = 0;
  for (const url of urls) {
    const bytes = await tamanoDe(directorio, url);
    if (bytes === null) {
      return null;
    }
    total += bytes;
  }
  return total;
}

function guardarTamano(prisma: PrismaClient, fila: FilaFoto, bytes: number): Promise<number> {
  return fila.tabla === 'producto_fotos'
    ? prisma.$executeRaw`UPDATE "producto_fotos" SET "bytes" = ${bytes}
        WHERE "id" = ${fila.id} AND "bytes" IS NULL`
    : prisma.$executeRaw`UPDATE "devolucion_fotos" SET "bytes" = ${bytes}
        WHERE "id" = ${fila.id} AND "bytes" IS NULL`;
}

export async function medirFotos(
  prisma: PrismaClient,
  directorio: string,
  guardar: boolean,
): Promise<MedicionEmpresa[]> {
  const filas = await prisma.$queryRaw<FilaFoto[]>`
    SELECT 'producto_fotos' AS "tabla", "id", "empresa_id" AS "empresaId",
      ARRAY["url", "url_miniatura"] AS "urls", "bytes" FROM "producto_fotos"
    UNION ALL
    SELECT 'devolucion_fotos', "id", "empresa_id", ARRAY["url"], "bytes" FROM "devolucion_fotos"
    ORDER BY "empresaId", "tabla", "id"`;
  const mediciones = new Map<number, MedicionEmpresa>();
  for (const fila of filas) {
    const medicion = mediciones.get(fila.empresaId) ?? {
      empresaId: fila.empresaId,
      fotosProductos: 0,
      fotosDevoluciones: 0,
      bytesReales: 0,
      bytesGuardados: 0,
      sinTamano: 0,
      conDiferencia: 0,
      sinMedir: 0,
      tamanosGuardados: 0,
    };
    mediciones.set(fila.empresaId, medicion);
    medicion[fila.tabla === 'producto_fotos' ? 'fotosProductos' : 'fotosDevoluciones'] += 1;
    medicion.bytesGuardados += fila.bytes ?? 0;
    medicion.sinTamano += fila.bytes === null ? 1 : 0;
    const reales = await tamanoTotal(directorio, fila.urls);
    if (reales === null) {
      medicion.sinMedir += 1;
      continue;
    }
    medicion.bytesReales += reales;
    medicion.conDiferencia += fila.bytes !== null && fila.bytes !== reales ? 1 : 0;
    if (guardar && fila.bytes === null && reales > 0) {
      medicion.tamanosGuardados += await guardarTamano(prisma, fila, reales);
    }
  }
  return [...mediciones.values()];
}

export interface OpcionesMedicion {
  base: string;
  guardar: boolean;
}

export const AYUDA_MEDICION =
  'Uso: npm run fotos:medir -- --base <nombre de la base> [--guardar]. Sin --guardar no cambia nada.';

export function leerOpcionesMedicion(argumentos: string[]): OpcionesMedicion | null {
  const [bandera, base, guardar, ...resto] = argumentos;
  if (
    bandera !== '--base' ||
    !base ||
    base.startsWith('--') ||
    (guardar !== undefined && guardar !== '--guardar') ||
    resto.length > 0
  ) {
    return null;
  }
  return { base, guardar: guardar === '--guardar' };
}
