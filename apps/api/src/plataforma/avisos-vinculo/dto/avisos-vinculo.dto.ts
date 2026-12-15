import { IsInt, Max, Min } from 'class-validator';
import type { SolicitudReenvioAviso } from '@almacenity/tipos';
import { ENTERO_MAXIMO, MotivoDto } from '../../reclamos/dto/reclamos.dto';

export class ReenviarAvisoDto extends MotivoDto implements SolicitudReenvioAviso {
  @Max(ENTERO_MAXIMO, { message: 'La generación no es válida' })
  @Min(1, { message: 'La generación no es válida' })
  @IsInt({ message: 'La generación no es válida' })
  generacion: number;
}
