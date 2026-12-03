import { IsString, Matches } from 'class-validator';
import { PATRON_CODIGO_EMPRESA } from '../codigo-empresa';

export class AsignarCodigoEmpresaDto {
  @IsString({ message: 'El código de empresa es obligatorio' })
  @Matches(PATRON_CODIGO_EMPRESA, {
    message:
      'El código de empresa debe tener de 3 a 40 caracteres en minúsculas (letras, números y guiones) y empezar y terminar con letra o número',
  })
  codigo: string;
}
