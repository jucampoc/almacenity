import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  MOTIVOS_REVISION_AVISO,
  type MotivoRevisionAviso,
  type ResultadoCierreAviso,
  type SolicitudCierreAviso,
  type SolicitudReenvioAviso,
} from '@almacenity/tipos';
import { ENTERO_MAXIMO, MotivoDto, PaginaDto } from '../../reclamos/dto/reclamos.dto';

export class ReenviarAvisoDto extends MotivoDto implements SolicitudReenvioAviso {
  @Max(ENTERO_MAXIMO, { message: 'La generación no es válida' })
  @Min(1, { message: 'La generación no es válida' })
  @IsInt({ message: 'La generación no es válida' })
  generacion: number;

  @IsOptional()
  @IsBoolean({ message: 'La confirmación del posible duplicado no es válida' })
  aceptaDuplicado?: boolean;
}

export class CerrarAvisoDto extends MotivoDto implements SolicitudCierreAviso {
  @Max(ENTERO_MAXIMO, { message: 'La generación no es válida' })
  @Min(1, { message: 'La generación no es válida' })
  @IsInt({ message: 'La generación no es válida' })
  generacion: number;

  @IsIn(['entrega_confirmada', 'entrega_no_confirmada'], {
    message: 'El resultado del cierre no es válido',
  })
  resultado: ResultadoCierreAviso;
}

export class ListarRevisionDto extends PaginaDto {
  @IsOptional()
  @IsIn(MOTIVOS_REVISION_AVISO, { message: 'El motivo de la revisión no es válido' })
  motivo?: MotivoRevisionAviso;
}
