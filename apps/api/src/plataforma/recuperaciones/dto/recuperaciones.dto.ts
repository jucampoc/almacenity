import { IsIn, IsOptional } from 'class-validator';
import {
  ESTADOS_RECUPERACION,
  type DecisionAprobacion,
  type DecisionRevisionRecuperacion,
  type EstadoRecuperacion,
  type SolicitudAprobacionRecuperacion,
  type SolicitudRevisionRecuperacion,
} from '@almacenity/tipos';
import { MotivoDto, PaginaDto } from '../../reclamos/dto/reclamos.dto';

export class ListarRecuperacionesDto extends PaginaDto {
  @IsIn(ESTADOS_RECUPERACION, { message: 'El estado no es válido' })
  @IsOptional()
  estado?: EstadoRecuperacion;
}

export class RevisarRecuperacionDto extends MotivoDto implements SolicitudRevisionRecuperacion {
  @IsIn(['favorable', 'rechazada'], { message: 'La decisión no es válida' })
  decision: DecisionRevisionRecuperacion;
}

export class AprobarRecuperacionDto extends MotivoDto implements SolicitudAprobacionRecuperacion {
  @IsIn(['aprobada', 'rechazada'], { message: 'La decisión no es válida' })
  decision: DecisionAprobacion;
}
