import { IsBoolean, IsNumber, IsPositive, Max, Min, ValidateIf } from 'class-validator';
import type { SolicitudCatalogoMayorista, SolicitudPrecioMayorista } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

const MONTO_MAXIMO = 9_999_999_999.99;

export class GuardarMayoristaDto implements SolicitudCatalogoMayorista {
  @IsBoolean({ message: MENSAJES_INVENTARIO.mayoristaActivo })
  activo: boolean;

  @ValidateIf(function (_datos: object, valor: unknown) {
    return valor !== null;
  })
  @Max(100, { message: MENSAJES_INVENTARIO.descuentoRango })
  @Min(0, { message: MENSAJES_INVENTARIO.descuentoRango })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_INVENTARIO.descuentoNumero })
  descuentoPorcentaje: number | null;

  @ValidateIf(function (_datos: object, valor: unknown) {
    return valor !== null;
  })
  @Max(MONTO_MAXIMO, { message: MENSAJES_INVENTARIO.compraMinimaNumero })
  @IsPositive({ message: MENSAJES_INVENTARIO.compraMinimaPositiva })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_INVENTARIO.compraMinimaNumero })
  compraMinima: number | null;
}

export class GuardarPrecioMayoristaDto implements SolicitudPrecioMayorista {
  @ValidateIf(function (_datos: object, valor: unknown) {
    return valor !== null;
  })
  @Max(MONTO_MAXIMO, { message: MENSAJES_INVENTARIO.precioMayoristaNumero })
  @IsPositive({ message: MENSAJES_INVENTARIO.precioMayoristaPositivo })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: MENSAJES_INVENTARIO.precioMayoristaNumero })
  precioMayorista: number | null;
}
