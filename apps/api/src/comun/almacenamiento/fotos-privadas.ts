import { Inject, Injectable } from '@nestjs/common';
import { empresaExigida } from '../contexto/contexto-peticion';
import { ALMACENAMIENTO_ARCHIVOS, type AlmacenamientoArchivos } from './almacenamiento-archivos';
import { analizarClave, esClaveDe } from './claves-archivos';
import { FIRMA_ARCHIVOS, type FirmaArchivos } from './firma-archivos';

@Injectable()
export class FotosPrivadas {
  constructor(
    @Inject(ALMACENAMIENTO_ARCHIVOS) private readonly almacenamiento: AlmacenamientoArchivos,
    @Inject(FIRMA_ARCHIVOS) private readonly firma: FirmaArchivos,
  ) {}

  urlFotoDevolucion(url: string, devolucionId: number): string {
    const clave = this.almacenamiento.claveDesdeUrl(url);
    if (clave === null) {
      return url;
    }
    const analizada = analizarClave(clave);
    if (analizada?.empresaId === null) {
      return url;
    }
    if (!esClaveDe(analizada, empresaExigida(), 'devoluciones', devolucionId)) {
      return url;
    }
    return this.firma.urlFirmada(clave);
  }
}
