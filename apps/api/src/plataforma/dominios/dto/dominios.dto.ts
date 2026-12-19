import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import {
  LONGITUD_DOMINIO_EMPRESA,
  LONGITUD_NOMBRE_EMPRESA,
  type SolicitudDominioEmpresa,
} from '@almacenity/tipos';
import { PaginaDto } from '../../reclamos/dto/reclamos.dto';

export class ListarEmpresasDominiosDto extends PaginaDto {
  @MaxLength(LONGITUD_NOMBRE_EMPRESA, {
    message: `El nombre admite máximo ${LONGITUD_NOMBRE_EMPRESA} caracteres`,
  })
  @IsString({ message: 'El nombre debe ser texto' })
  @IsOptional()
  nombre?: string;
}

export class IniciarDominioDto implements SolicitudDominioEmpresa {
  @MaxLength(LONGITUD_DOMINIO_EMPRESA, { message: 'El dominio es demasiado largo' })
  @MinLength(1, { message: 'El dominio es obligatorio' })
  @IsString({ message: 'El dominio es obligatorio' })
  dominio: string;
}
