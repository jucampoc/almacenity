import { IsDefined, IsIn } from 'class-validator';
import {
  RESOLUCIONES_DEVOLUCION,
  type ResolucionEstadoDevolucion,
  type SolicitudResolverDevolucion,
} from '@almacenity/tipos';
import { MENSAJES_RESOLVER_DEVOLUCION } from '../../dto/mensajes-ventas';

export class ResolverDevolucionDto implements SolicitudResolverDevolucion {
  @IsIn(RESOLUCIONES_DEVOLUCION, { message: MENSAJES_RESOLVER_DEVOLUCION.estadoInvalido })
  @IsDefined({ message: MENSAJES_RESOLVER_DEVOLUCION.estadoObligatorio })
  estado: ResolucionEstadoDevolucion;
}
