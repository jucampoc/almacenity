import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  ESTADOS_CORRECCION_VINCULO,
  type DecisionAprobacion,
  type EstadoCorreccionVinculo,
  type SolicitudAprobacionCorreccion,
  type SolicitudCorreccionVinculo,
} from '@almacenity/tipos';
import { aNumero, ENTERO_MAXIMO, MotivoDto, PaginaDto } from '../../reclamos/dto/reclamos.dto';

export class ListarCorreccionesDto extends PaginaDto {
  @IsIn(ESTADOS_CORRECCION_VINCULO, { message: 'El estado no es válido' })
  @IsOptional()
  estado?: EstadoCorreccionVinculo;

  @Max(ENTERO_MAXIMO, { message: 'El caso no es válido' })
  @Min(1, { message: 'El caso no es válido' })
  @IsInt({ message: 'El caso no es válido' })
  @Type(aNumero)
  @IsOptional()
  reclamoId?: number;
}

export class ProponerCorreccionDto extends MotivoDto implements SolicitudCorreccionVinculo {
  @Max(ENTERO_MAXIMO, { message: 'El caso no es válido' })
  @Min(1, { message: 'El caso no es válido' })
  @IsInt({ message: 'El caso no es válido' })
  reclamoId: number;

  @Max(ENTERO_MAXIMO, { message: 'La evidencia no es válida' })
  @Min(1, { message: 'La evidencia no es válida' })
  @IsInt({ message: 'La evidencia no es válida' })
  evidenciaId: number;
}

export class AprobarCorreccionDto extends MotivoDto implements SolicitudAprobacionCorreccion {
  @IsIn(['aprobada', 'rechazada'], { message: 'La decisión no es válida' })
  decision: DecisionAprobacion;
}
