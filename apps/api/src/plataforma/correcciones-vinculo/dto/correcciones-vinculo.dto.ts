import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  ESTADOS_CORRECCION_VINCULO,
  ESTADOS_SOLICITUD_SEPARACION,
  OPERACIONES_CORRECCION_VINCULO,
  type DecisionAprobacion,
  type EstadoCorreccionVinculo,
  type EstadoSolicitudSeparacion,
  type OperacionCorreccionVinculo,
  type SolicitudAprobacionCorreccion,
  type SolicitudRevincularPerfil,
  type SolicitudSepararVinculo,
} from '@almacenity/tipos';
import { aNumero, ENTERO_MAXIMO, MotivoDto, PaginaDto } from '../../reclamos/dto/reclamos.dto';

export class ListarCorreccionesDto extends PaginaDto {
  @IsIn(ESTADOS_CORRECCION_VINCULO, { message: 'El estado no es válido' })
  @IsOptional()
  estado?: EstadoCorreccionVinculo;

  @IsIn(OPERACIONES_CORRECCION_VINCULO, { message: 'La operación no es válida' })
  @IsOptional()
  operacion?: OperacionCorreccionVinculo;

  @Max(ENTERO_MAXIMO, { message: 'La solicitud no es válida' })
  @Min(1, { message: 'La solicitud no es válida' })
  @IsInt({ message: 'La solicitud no es válida' })
  @Type(aNumero)
  @IsOptional()
  solicitudId?: number;

  @Max(ENTERO_MAXIMO, { message: 'El caso no es válido' })
  @Min(1, { message: 'El caso no es válido' })
  @IsInt({ message: 'El caso no es válido' })
  @Type(aNumero)
  @IsOptional()
  reclamoId?: number;
}

export class ListarSolicitudesDto extends PaginaDto {
  @IsIn(ESTADOS_SOLICITUD_SEPARACION, { message: 'El estado no es válido' })
  @IsOptional()
  estado?: EstadoSolicitudSeparacion;
}

export class SepararVinculoDto extends MotivoDto implements SolicitudSepararVinculo {
  @Max(ENTERO_MAXIMO, { message: 'La solicitud no es válida' })
  @Min(1, { message: 'La solicitud no es válida' })
  @IsInt({ message: 'La solicitud no es válida' })
  solicitudId: number;
}

export class RevincularPerfilDto extends MotivoDto implements SolicitudRevincularPerfil {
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
