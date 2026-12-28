import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  MAXIMO_DESTINO_ENLACE,
  MAXIMO_ENLACES_BIENVENIDA,
  MAXIMO_TITULO_ENLACE,
  REDES_BIENVENIDA,
  type RedBienvenida,
} from '@almacenity/tipos';

export class EnlaceBienvenidaDto {
  @IsIn(REDES_BIENVENIDA, { message: 'La red del enlace no es válida' })
  red: RedBienvenida;

  @IsString({ message: 'Cada enlace necesita una dirección' })
  @MinLength(1, { message: 'Cada enlace necesita una dirección' })
  @MaxLength(MAXIMO_DESTINO_ENLACE, {
    message: `Cada enlace admite máximo ${MAXIMO_DESTINO_ENLACE} caracteres`,
  })
  destino: string;

  @IsOptional()
  @IsString({ message: 'El nombre del enlace debe ser un texto' })
  @MaxLength(MAXIMO_TITULO_ENLACE, {
    message: `El nombre del enlace admite máximo ${MAXIMO_TITULO_ENLACE} caracteres`,
  })
  titulo: string | null = null;
}

export class GuardarBienvenidaDto {
  @Matches(/^#[0-9a-f]{6}$/i, { message: 'El color no es válido' })
  color: string;

  @IsBoolean({ message: 'Indica si se muestra el catálogo' })
  mostrarCatalogo: boolean;

  @IsArray({ message: 'Los enlaces no son válidos' })
  @ArrayMaxSize(MAXIMO_ENLACES_BIENVENIDA, {
    message: `Puedes agregar máximo ${MAXIMO_ENLACES_BIENVENIDA} enlaces`,
  })
  @ValidateNested({ each: true })
  @Type(function () {
    return EnlaceBienvenidaDto;
  })
  enlaces: EnlaceBienvenidaDto[];
}
