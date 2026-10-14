import { IsDefined, IsIn, IsInt, IsISO8601, IsOptional, Max, Min } from 'class-validator';
import {
  FORMAS_PAGO,
  PLAZO_MAXIMO_DIAS,
  type FormaPago,
  type SolicitudFacturarPedido,
} from '@almacenity/tipos';
import { MENSAJES_EDICION } from '../../dto/mensajes-ventas';

export const MENSAJES_FACTURACION = {
  formaPagoObligatoria: 'La forma de pago es obligatoria',
  formaPagoInvalida: 'La forma de pago debe ser contado o financiado',
  plazoRango: `El plazo debe ser un número entero de días entre 1 y ${PLAZO_MAXIMO_DIAS}`,
};

export class FacturarPedidoDto implements SolicitudFacturarPedido {
  @IsIn(FORMAS_PAGO, { message: MENSAJES_FACTURACION.formaPagoInvalida })
  @IsDefined({ message: MENSAJES_FACTURACION.formaPagoObligatoria })
  formaPago: FormaPago;

  @Max(PLAZO_MAXIMO_DIAS, { message: MENSAJES_FACTURACION.plazoRango })
  @Min(1, { message: MENSAJES_FACTURACION.plazoRango })
  @IsInt({ message: MENSAJES_FACTURACION.plazoRango })
  @IsOptional()
  plazoDias?: number;

  @IsISO8601({ strict: true }, { message: MENSAJES_EDICION.versionFormato })
  @IsDefined({ message: MENSAJES_EDICION.versionObligatoria })
  versionEsperada: string;
}
