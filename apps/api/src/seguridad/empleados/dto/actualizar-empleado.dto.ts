import { IsBoolean, IsOptional } from 'class-validator';
import type { SolicitudActualizarEmpleado } from '@almacenity/tipos';
import { MENSAJES_USUARIO } from '../../dto/mensajes-usuario';
import { ReglasNombre } from '../../dto/reglas-datos';

export class ActualizarEmpleadoDto implements SolicitudActualizarEmpleado {
  @ReglasNombre()
  @IsOptional()
  nombre?: string;

  @IsBoolean({ message: MENSAJES_USUARIO.activoBooleano })
  @IsOptional()
  activo?: boolean;
}
