import { Injectable } from '@nestjs/common';
import { ConexionLimitesService } from '../../plataforma/conexion/conexion-limites.service';
import type { TipoDeteccion } from './reglas-deteccion-accesos';

@Injectable()
export class DeteccionesAccesoRepository {
  constructor(private readonly conexion: ConexionLimitesService) {}

  async sumar(tipo: TipoDeteccion, operacion: string): Promise<void> {
    await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw`
        SELECT public.sumar_deteccion_acceso(${tipo}::text, ${operacion}::text)::text`;
    });
  }
}
