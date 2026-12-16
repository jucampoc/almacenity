import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { aNumero } from '../../reclamos/dto/reclamos.dto';

export const DIAS_METRICAS = 7;
export const DIAS_METRICAS_MAXIMO = 31;
const MENSAJE_DIAS = `Los días deben ser un entero entre 1 y ${DIAS_METRICAS_MAXIMO}`;

export class ConsultarMetricasDto {
  @Max(DIAS_METRICAS_MAXIMO, { message: MENSAJE_DIAS })
  @Min(1, { message: MENSAJE_DIAS })
  @IsInt({ message: MENSAJE_DIAS })
  @Type(aNumero)
  @IsOptional()
  dias?: number;
}
