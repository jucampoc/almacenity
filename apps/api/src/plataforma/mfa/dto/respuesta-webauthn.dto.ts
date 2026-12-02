import { IsNotEmptyObject, IsObject } from 'class-validator';

export class RespuestaWebauthnDto {
  @IsObject({ message: 'La respuesta de la passkey no es válida' })
  @IsNotEmptyObject({}, { message: 'La respuesta de la passkey no es válida' })
  respuesta: Record<string, unknown>;
}
