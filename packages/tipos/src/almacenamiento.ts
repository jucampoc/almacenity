export interface ConsumoAlmacenamientoEmpresa {
  empresaId: number;
  empresa: string;
  fotosProductos: number;
  bytesProductos: number;
  fotosDevoluciones: number;
  bytesDevoluciones: number;
  bytesTotales: number;
  fotosSinTamano: number;
  archivosPorEliminar: number;
  limiteContratadoBytes: number | null;
}
