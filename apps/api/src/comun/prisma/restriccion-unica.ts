import { Prisma } from '../../generated/prisma/client';

interface CausaErrorAdaptador {
  constraint?: { fields?: string[]; index?: string };
  table?: string;
}

interface MetaErrorAdaptador {
  driverAdapterError?: { cause?: CausaErrorAdaptador };
}

export interface RestriccionUnica {
  tabla: string | null;
  campos: string[];
}

const CODIGO_RESTRICCION_UNICA = 'P2002';
const SUFIJO_INDICE_UNICO = '_key';

function camposDesdeIndice(indice: string, tabla: string | undefined): string {
  let nombre = indice;
  if (tabla && nombre.startsWith(`${tabla}_`)) {
    nombre = nombre.slice(tabla.length + 1);
  }
  if (nombre.endsWith(SUFIJO_INDICE_UNICO)) {
    nombre = nombre.slice(0, -SUFIJO_INDICE_UNICO.length);
  }
  return nombre;
}

export function restriccionUnica(error: unknown): RestriccionUnica | null {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== CODIGO_RESTRICCION_UNICA
  ) {
    return null;
  }
  const causa = (error.meta as MetaErrorAdaptador | undefined)?.driverAdapterError?.cause;
  const tabla = causa?.table ?? null;
  const restriccion = causa?.constraint;
  if (restriccion?.fields) {
    return { tabla, campos: restriccion.fields };
  }
  if (restriccion?.index) {
    return { tabla, campos: [camposDesdeIndice(restriccion.index, causa?.table)] };
  }
  return { tabla, campos: [] };
}

export function violaRestriccionUnica(
  restriccion: RestriccionUnica | null,
  tabla: string,
  campo: string,
): boolean {
  return restriccion !== null && restriccion.tabla === tabla && restriccion.campos.includes(campo);
}
