import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsPositive } from 'class-validator';

export class SubirFotoDto {
  @IsPositive({ message: 'La variante debe ser un número entero positivo' })
  @IsInt({ message: 'La variante debe ser un número entero positivo' })
  @Type(function () {
    return Number;
  })
  @IsOptional()
  varianteId?: number;
}
