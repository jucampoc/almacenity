import { Injectable } from '@nestjs/common';
import type { ConsumoAlmacenamientoEmpresa } from '@almacenity/tipos';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { AlmacenamientoPlataformaRepository } from './almacenamiento-plataforma.repository';

@Injectable()
export class AlmacenamientoPlataformaService {
  constructor(private readonly repositorio: AlmacenamientoPlataformaRepository) {}

  async consultar(sesion: SesionPlataformaActual): Promise<ConsumoAlmacenamientoEmpresa[]> {
    const repositorio = this.repositorio;
    const filas = await disponible(function () {
      return repositorio.consultar(hashDeIdentificadorSesion(sesion.identificador));
    });
    return filas.map(function (fila) {
      return { ...fila, bytesTotales: fila.bytesProductos + fila.bytesDevoluciones };
    });
  }
}
