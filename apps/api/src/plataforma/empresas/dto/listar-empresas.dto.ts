import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  ESTADOS_OPERATIVOS_EMPRESA,
  LONGITUD_NOMBRE_EMPRESA,
  type EstadoOperativoEmpresa,
  type FiltroEmpresasPlataforma,
} from '@almacenity/tipos';

export class ListarEmpresasDto implements FiltroEmpresasPlataforma {
  @MaxLength(LONGITUD_NOMBRE_EMPRESA, {
    message: `El nombre admite máximo ${LONGITUD_NOMBRE_EMPRESA} caracteres`,
  })
  @IsString({ message: 'El nombre debe ser texto' })
  @IsOptional()
  nombre?: string;

  @IsIn(ESTADOS_OPERATIVOS_EMPRESA, { message: 'El estado no es válido' })
  @IsOptional()
  estado?: EstadoOperativoEmpresa;
}
