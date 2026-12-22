import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AlmacenamientoArchivos } from './almacenamiento-archivos';
import { analizarClave } from './claves-archivos';

export const RUTA_PUBLICA_ARCHIVOS = '/api/archivos';
export const MENSAJE_CLAVE_INVALIDA = 'La clave del archivo no es válida';

export function claveDesdeUrlPublica(url: string): string | null {
  const prefijo = `${RUTA_PUBLICA_ARCHIVOS}/`;
  if (!url.startsWith(prefijo)) {
    return null;
  }
  const clave = url.slice(prefijo.length);
  return analizarClave(clave) ? clave : null;
}

export class AlmacenamientoLocal implements AlmacenamientoArchivos {
  constructor(private readonly directorio: string) {}

  async guardar(clave: string, contenido: Buffer): Promise<string> {
    if (!analizarClave(clave)) {
      throw new Error(MENSAJE_CLAVE_INVALIDA);
    }
    const ruta = join(this.directorio, clave);
    await mkdir(dirname(ruta), { recursive: true });
    await writeFile(ruta, contenido, { flag: 'wx' });
    return `${RUTA_PUBLICA_ARCHIVOS}/${clave}`;
  }

  async eliminar(clave: string): Promise<void> {
    if (!analizarClave(clave)) {
      return;
    }
    await rm(join(this.directorio, clave), { force: true });
  }

  claveDesdeUrl(url: string): string | null {
    return claveDesdeUrlPublica(url);
  }
}
