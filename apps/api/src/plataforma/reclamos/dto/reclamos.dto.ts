import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  ESTADOS_CASO_RECLAMO,
  LONGITUD_MOTIVO_SOPORTE,
  type DecisionAprobacion,
  type DecisionRevision,
  type EstadoCasoReclamo,
  type SolicitudAprobacionReclamo,
  type SolicitudRevisionReclamo,
} from '@almacenity/tipos';

export const ENTERO_MAXIMO = 2_147_483_647;
const PAGINA_MAXIMA = 100_000;
const MENSAJE_MOTIVO = `El motivo debe tener entre ${LONGITUD_MOTIVO_SOPORTE.minima} y ${LONGITUD_MOTIVO_SOPORTE.maxima} caracteres`;
const PATRON_MOTIVO = new RegExp(`\\S[\\s\\S]{${LONGITUD_MOTIVO_SOPORTE.minima - 2},}\\S`);

export function aNumero() {
  return Number;
}

export class PaginaDto {
  @Max(PAGINA_MAXIMA, { message: 'La página no es válida' })
  @Min(1, { message: 'La página no es válida' })
  @IsInt({ message: 'La página no es válida' })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;
}

export class ListarCasosDto extends PaginaDto {
  @IsIn(ESTADOS_CASO_RECLAMO, { message: 'El estado no es válido' })
  @IsOptional()
  estado?: EstadoCasoReclamo;
}

export class ListarRechazosDto extends PaginaDto {
  @Max(ENTERO_MAXIMO, { message: 'La empresa no es válida' })
  @Min(1, { message: 'La empresa no es válida' })
  @IsInt({ message: 'La empresa no es válida' })
  @Type(aNumero)
  @IsDefined({ message: 'La empresa es obligatoria' })
  empresaId: number;
}

export class MotivoDto {
  @Matches(PATRON_MOTIVO, { message: MENSAJE_MOTIVO })
  @MaxLength(LONGITUD_MOTIVO_SOPORTE.maxima, { message: MENSAJE_MOTIVO })
  @IsString({ message: 'El motivo es obligatorio' })
  motivo: string;
}

export class RevisarReclamoDto extends MotivoDto implements SolicitudRevisionReclamo {
  @IsIn(['vincular', 'no_resuelto'], { message: 'La decisión no es válida' })
  decision: DecisionRevision;

  @Max(ENTERO_MAXIMO, { message: 'La evidencia no es válida' })
  @Min(1, { message: 'La evidencia no es válida' })
  @IsInt({ message: 'La evidencia no es válida' })
  @ValidateIf(function (_cuerpo, valor) {
    return valor !== null;
  })
  evidenciaId: number | null;
}

export class AprobarReclamoDto extends MotivoDto implements SolicitudAprobacionReclamo {
  @Max(ENTERO_MAXIMO, { message: 'La revisión no es válida' })
  @Min(1, { message: 'La revisión no es válida' })
  @IsInt({ message: 'La revisión no es válida' })
  revisionId: number;

  @IsIn(['aprobada', 'rechazada'], { message: 'La decisión no es válida' })
  decision: DecisionAprobacion;
}
