import { Injectable } from '@nestjs/common';
import type { ConsumoAlmacenamientoEmpresa } from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export type FilaConsumo = Omit<ConsumoAlmacenamientoEmpresa, 'bytesTotales'>;

@Injectable()
export class AlmacenamientoPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  consultar(hashSesion: string): Promise<FilaConsumo[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaConsumo[]>`
        SELECT "empresa_id" AS "empresaId", "empresa",
               "fotos_productos"::float8 AS "fotosProductos",
               "bytes_productos"::float8 AS "bytesProductos",
               "fotos_devoluciones"::float8 AS "fotosDevoluciones",
               "bytes_devoluciones"::float8 AS "bytesDevoluciones",
               "sin_tamano"::float8 AS "fotosSinTamano",
               "archivos_por_eliminar"::float8 AS "archivosPorEliminar",
               "limite_contratado_bytes"::float8 AS "limiteContratadoBytes"
        FROM public.consumo_almacenamiento_operador(${hashSesion})`;
    });
  }
}
