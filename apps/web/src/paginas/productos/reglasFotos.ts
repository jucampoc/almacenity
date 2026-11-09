export const MAXIMO_FOTOS = 10;
export const TAMANO_MAXIMO_MB = 10;
export const TAMANO_MAXIMO_BYTES = TAMANO_MAXIMO_MB * 1024 * 1024;
export const TIPOS_ACEPTADOS = 'image/jpeg,image/png,image/webp';

export type EstadoSubida = 'espera' | 'subiendo' | 'lista' | 'error';

export interface Subida {
  clave: string;
  nombre: string;
  estado: EstadoSubida;
  mensaje?: string;
}

export interface ArchivosClasificados {
  aceptados: File[];
  rechazos: string[];
}

export function clasificarArchivos(archivos: File[], cupo: number): ArchivosClasificados {
  const tipos = TIPOS_ACEPTADOS.split(',');
  const aceptados: File[] = [];
  const rechazos: string[] = [];
  for (const archivo of archivos) {
    if (!tipos.includes(archivo.type)) {
      rechazos.push(`${archivo.name}: el formato debe ser JPG, PNG o WebP`);
    } else if (archivo.size > TAMANO_MAXIMO_BYTES) {
      rechazos.push(`${archivo.name}: pesa más de ${TAMANO_MAXIMO_MB} MB`);
    } else if (aceptados.length >= cupo) {
      rechazos.push(`${archivo.name}: supera el máximo de ${MAXIMO_FOTOS} fotos por producto`);
    } else {
      aceptados.push(archivo);
    }
  }
  return { aceptados, rechazos };
}
