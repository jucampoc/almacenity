import { IsDefined, IsIn } from 'class-validator';
import {
  ESTADOS_PERMISO_USUARIO,
  type EstadoPermisoUsuario,
  type SolicitudCambiarPermiso,
} from '@almacenity/tipos';
import { MENSAJES_CAMBIO_PERMISO } from '../../dto/mensajes-usuario';

export class CambiarPermisoDto implements SolicitudCambiarPermiso {
  @IsIn(ESTADOS_PERMISO_USUARIO, { message: MENSAJES_CAMBIO_PERMISO.estadoInvalido })
  @IsDefined({ message: MENSAJES_CAMBIO_PERMISO.estadoObligatorio })
  estado: EstadoPermisoUsuario;
}
