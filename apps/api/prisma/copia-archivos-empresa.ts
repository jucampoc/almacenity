import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  analizarClave,
  claveAntigua,
  claveDeEmpresa,
  type ClaveArchivo,
  type TipoArchivo,
} from '../src/comun/almacenamiento/claves-archivos';
import type { PrismaClient } from '../src/generated/prisma/client';

export type ModoCopia = 'copiar' | 'verificar' | 'revertir';

export interface ResumenTabla {
  revisadas: number;
  actualizadas: number;
  pendientes: number;
  yaMigradas: number;
  externas: number;
  conProblemas: number;
}

export interface ResultadoCopia {
  modo: ModoCopia;
  empresaId: number;
  productoFotos: ResumenTabla;
  devolucionFotos: ResumenTabla;
  archivosCopiados: number;
  archivosExistentes: number;
  problemas: string[];
}

interface FilaFoto {
  id: number;
  propietarioId: number;
  urls: string[];
}

interface Tabla {
  nombre: 'producto_fotos' | 'devolucion_fotos';
  tipo: TipoArchivo;
  propietario: string;
  columnas: string[];
}

const PREFIJO_URL = '/api/archivos/';
const TABLAS: Tabla[] = [
  {
    nombre: 'producto_fotos',
    tipo: 'productos',
    propietario: 'producto_id',
    columnas: ['url', 'url_miniatura'],
  },
  {
    nombre: 'devolucion_fotos',
    tipo: 'devoluciones',
    propietario: 'devolucion_id',
    columnas: ['url'],
  },
];

function resumenVacio(): ResumenTabla {
  return {
    revisadas: 0,
    actualizadas: 0,
    pendientes: 0,
    yaMigradas: 0,
    externas: 0,
    conProblemas: 0,
  };
}

async function huella(ruta: string): Promise<string | null> {
  try {
    return createHash('sha256')
      .update(await readFile(ruta))
      .digest('hex');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function esCodigo(error: unknown, codigo: string): boolean {
  return (error as NodeJS.ErrnoException).code === codigo;
}

export async function copiarArchivosEmpresa(
  prisma: PrismaClient,
  directorio: string,
  empresaId: number,
  modo: ModoCopia,
): Promise<ResultadoCopia> {
  const resultado: ResultadoCopia = {
    modo,
    empresaId,
    productoFotos: resumenVacio(),
    devolucionFotos: resumenVacio(),
    archivosCopiados: 0,
    archivosExistentes: 0,
    problemas: [],
  };

  function ruta(clave: string): string {
    return join(directorio, clave);
  }

  async function copiarSinSobrescribir(origen: string, destino: string): Promise<string | null> {
    const deOrigen = await huella(ruta(origen));
    const deDestino = await huella(ruta(destino));
    if (deDestino !== null) {
      if (deOrigen !== null && deOrigen !== deDestino) {
        return `el destino ${destino} ya existe con otro contenido que ${origen}; no se sobrescribe`;
      }
      resultado.archivosExistentes++;
      return null;
    }
    if (deOrigen === null) {
      return `falta el archivo de origen ${origen}`;
    }
    if (modo === 'verificar') {
      return null;
    }
    await mkdir(dirname(ruta(destino)), { recursive: true });
    const temporal = `${ruta(destino)}.${randomUUID()}.tmp`;
    try {
      await copyFile(ruta(origen), temporal, constants.COPYFILE_EXCL);
      if ((await huella(temporal)) !== deOrigen) {
        return `la copia de ${origen} no coincide con el origen`;
      }
      try {
        await link(temporal, ruta(destino));
      } catch (error) {
        if (!esCodigo(error, 'EEXIST')) {
          throw error;
        }
        if ((await huella(ruta(destino))) !== deOrigen) {
          return `el destino ${destino} apareció con otro contenido durante la copia; no se sobrescribe`;
        }
        resultado.archivosExistentes++;
        return null;
      }
      resultado.archivosCopiados++;
      return null;
    } finally {
      await rm(temporal, { force: true });
    }
  }

  async function filas(tabla: Tabla): Promise<FilaFoto[]> {
    const columnas = tabla.columnas
      .map(function (columna, indice) {
        return `"${columna}" AS "u${indice}"`;
      })
      .join(', ');
    const crudas = await prisma.$queryRawUnsafe<Record<string, string | number>[]>(
      `SELECT "id", "${tabla.propietario}" AS "propietarioId", ${columnas}
       FROM "${tabla.nombre}" WHERE "empresa_id" = $1 ORDER BY "id"`,
      empresaId,
    );
    return crudas.map(function (cruda) {
      return {
        id: cruda.id as number,
        propietarioId: cruda.propietarioId as number,
        urls: tabla.columnas.map(function (_columna, indice) {
          return cruda[`u${indice}`] as string;
        }),
      };
    });
  }

  async function actualizar(tabla: Tabla, fila: FilaFoto, nuevas: string[]): Promise<boolean> {
    const asignaciones = tabla.columnas
      .map(function (columna, indice) {
        return `"${columna}" = $${indice + 2}`;
      })
      .join(', ');
    const condiciones = tabla.columnas
      .map(function (columna, indice) {
        return `"${columna}" = $${indice + 2 + tabla.columnas.length}`;
      })
      .join(' AND ');
    const cambiadas = await prisma.$executeRawUnsafe(
      `UPDATE "${tabla.nombre}" SET ${asignaciones}, "actualizado_en" = now()
       WHERE "id" = $1 AND ${condiciones}`,
      fila.id,
      ...nuevas,
      ...fila.urls,
    );
    return cambiadas === 1;
  }

  function claveDe(url: string): ClaveArchivo | null | undefined {
    if (!url.startsWith(PREFIJO_URL)) {
      return undefined;
    }
    return analizarClave(url.slice(PREFIJO_URL.length));
  }

  async function procesar(tabla: Tabla, fila: FilaFoto, resumen: ResumenTabla): Promise<void> {
    const etiqueta = `${tabla.nombre} ${fila.id}`;
    const claves = fila.urls.map(claveDe);
    if (
      claves.every(function (clave) {
        return clave === undefined;
      })
    ) {
      resumen.externas++;
      return;
    }
    const invalida = claves.some(function (clave) {
      return (
        !clave ||
        clave.tipo !== tabla.tipo ||
        clave.propietarioId !== fila.propietarioId ||
        (clave.empresaId !== null && clave.empresaId !== empresaId)
      );
    });
    if (invalida) {
      resultado.problemas.push(`${etiqueta}: URL no reconocida o de otro propietario; se omite`);
      resumen.conProblemas++;
      return;
    }
    const validas = claves as ClaveArchivo[];
    const antiguas = validas.filter(function (clave) {
      return clave.empresaId === null;
    });
    const deseadaNueva = modo !== 'revertir';
    const pares = validas.map(function (clave) {
      const nueva = claveDeEmpresa(empresaId, tabla.tipo, fila.propietarioId, clave.archivo);
      const antigua = claveAntigua(tabla.tipo, fila.propietarioId, clave.archivo);
      return deseadaNueva
        ? { origen: antigua, destino: nueva }
        : { origen: nueva, destino: antigua };
    });
    const yaEnDestino = deseadaNueva ? antiguas.length === 0 : antiguas.length === validas.length;
    if (yaEnDestino) {
      for (const par of pares) {
        if ((await huella(ruta(par.destino))) === null) {
          resultado.problemas.push(`${etiqueta}: falta el archivo ${par.destino}`);
          resumen.conProblemas++;
          return;
        }
      }
      resumen.yaMigradas++;
      return;
    }
    for (const par of pares) {
      const origenActual = validas.some(function (clave) {
        return clave.clave === par.origen;
      });
      const problema = origenActual
        ? await copiarSinSobrescribir(par.origen, par.destino)
        : (await huella(ruta(par.destino))) === null
          ? `falta el archivo ${par.destino}`
          : null;
      if (problema) {
        resultado.problemas.push(`${etiqueta}: ${problema}`);
        resumen.conProblemas++;
        return;
      }
    }
    if (modo === 'verificar') {
      resumen.pendientes++;
      return;
    }
    const nuevas = pares.map(function (par) {
      return `${PREFIJO_URL}${par.destino}`;
    });
    if (await actualizar(tabla, fila, nuevas)) {
      resumen.actualizadas++;
      return;
    }
    resultado.problemas.push(`${etiqueta}: la fila cambió durante la copia; vuelve a ejecutar`);
    resumen.conProblemas++;
  }

  for (const tabla of TABLAS) {
    const resumen =
      tabla.nombre === 'producto_fotos' ? resultado.productoFotos : resultado.devolucionFotos;
    for (const fila of await filas(tabla)) {
      resumen.revisadas++;
      await procesar(tabla, fila, resumen);
    }
  }
  return resultado;
}
