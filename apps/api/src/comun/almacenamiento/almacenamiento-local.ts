import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AlmacenamientoArchivos } from './almacenamiento-archivos';

export const RUTA_PUBLICA_ARCHIVOS = '/api/archivos';

export class AlmacenamientoLocal implements AlmacenamientoArchivos {
  constructor(private readonly directorio: string) {}

  async guardar(clave: string, contenido: Buffer): Promise<string> {
    const ruta = join(this.directorio, clave);
    await mkdir(dirname(ruta), { recursive: true });
    await writeFile(ruta, contenido);
    return `${RUTA_PUBLICA_ARCHIVOS}/${clave}`;
  }

  async eliminar(clave: string): Promise<void> {
    await rm(join(this.directorio, clave), { force: true });
  }

  claveDesdeUrl(url: string): string {
    return url.slice(RUTA_PUBLICA_ARCHIVOS.length + 1);
  }
}
