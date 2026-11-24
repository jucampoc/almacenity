export const ALMACENAMIENTO_ARCHIVOS = Symbol('ALMACENAMIENTO_ARCHIVOS');

export interface AlmacenamientoArchivos {
  guardar(clave: string, contenido: Buffer, tipoContenido: string): Promise<string>;
  eliminar(clave: string): Promise<void>;
  claveDesdeUrl(url: string): string | null;
}
