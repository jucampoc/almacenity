import type { Readable } from 'node:stream';

export interface PeticionLectura {
  soloCabeceras: boolean;
  etiquetaConocida: string | null;
}

export type ArchivoLeido =
  | { estado: 'sin_cambios' }
  | {
      estado: 'encontrado';
      tamano: number | undefined;
      etiqueta: string | undefined;
      contenido: Readable | null;
    };

export interface LectorArchivos {
  leer(clave: string, peticion: PeticionLectura): Promise<ArchivoLeido | null>;
}
