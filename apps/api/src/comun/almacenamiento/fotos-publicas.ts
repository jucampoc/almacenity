import { Inject, Injectable } from '@nestjs/common';
import { ALMACENAMIENTO_ARCHIVOS, type AlmacenamientoArchivos } from './almacenamiento-archivos';
import { RUTA_PUBLICA_ARCHIVOS } from './almacenamiento-local';
import { analizarClave, esFotoDeProducto } from './claves-archivos';

@Injectable()
export class FotosPublicas {
  constructor(
    @Inject(ALMACENAMIENTO_ARCHIVOS) private readonly almacenamiento: AlmacenamientoArchivos,
  ) {}

  urlFotoProducto(url: string, empresaId: number, productoId: number): string | null {
    const clave = this.almacenamiento.claveDesdeUrl(url);
    if (clave === null) {
      return url.startsWith(`${RUTA_PUBLICA_ARCHIVOS}/`) ? null : url;
    }
    return esFotoDeProducto(analizarClave(clave), empresaId, productoId) ? url : null;
  }
}
