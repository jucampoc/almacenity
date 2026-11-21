import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  FORMAS_PAGO,
  NUMERO_MAXIMO_CUOTAS,
  PERIODICIDADES_CUOTAS,
  PLAZO_MAXIMO_DIAS,
  type FormaPago,
  type PeriodicidadCuotas,
  type PlanCuotasFactura,
  type SolicitudFacturarPedido,
} from '@almacenity/tipos';
import { MENSAJES_EDICION } from '../../dto/mensajes-ventas';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export const MENSAJES_FACTURACION = {
  formaPagoObligatoria: 'La forma de pago es obligatoria',
  formaPagoInvalida: 'La forma de pago debe ser contado o financiado',
  plazoRango: `El plazo debe ser un número entero de días entre 1 y ${PLAZO_MAXIMO_DIAS}`,
  planObjeto:
    'El plan de cuotas debe ser un objeto con periodicidad, número de cuotas y fecha de inicio',
  periodicidadObligatoria: 'La periodicidad de las cuotas es obligatoria',
  periodicidadInvalida: 'La periodicidad de las cuotas debe ser quincenal o mensual',
  numeroCuotasObligatorio: 'El número de cuotas es obligatorio',
  numeroCuotasRango: `El número de cuotas debe ser un entero entre 1 y ${NUMERO_MAXIMO_CUOTAS}`,
  fechaInicioObligatoria: 'La fecha de inicio de las cuotas es obligatoria',
  fechaInicioFormato: 'La fecha de inicio de las cuotas debe tener el formato AAAA-MM-DD',
  fechaInicioInvalida: 'La fecha de inicio de las cuotas no es una fecha válida',
};

export class PlanCuotasDto implements PlanCuotasFactura {
  @IsIn(PERIODICIDADES_CUOTAS, { message: MENSAJES_FACTURACION.periodicidadInvalida })
  @IsDefined({ message: MENSAJES_FACTURACION.periodicidadObligatoria })
  periodicidad: PeriodicidadCuotas;

  @Max(NUMERO_MAXIMO_CUOTAS, { message: MENSAJES_FACTURACION.numeroCuotasRango })
  @Min(1, { message: MENSAJES_FACTURACION.numeroCuotasRango })
  @IsInt({ message: MENSAJES_FACTURACION.numeroCuotasRango })
  @IsDefined({ message: MENSAJES_FACTURACION.numeroCuotasObligatorio })
  numeroCuotas: number;

  @IsISO8601({ strict: true }, { message: MENSAJES_FACTURACION.fechaInicioInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_FACTURACION.fechaInicioFormato })
  @IsString({ message: MENSAJES_FACTURACION.fechaInicioFormato })
  @IsDefined({ message: MENSAJES_FACTURACION.fechaInicioObligatoria })
  fechaInicio: string;
}

export class FacturarPedidoDto implements SolicitudFacturarPedido {
  @IsIn(FORMAS_PAGO, { message: MENSAJES_FACTURACION.formaPagoInvalida })
  @IsDefined({ message: MENSAJES_FACTURACION.formaPagoObligatoria })
  formaPago: FormaPago;

  @Max(PLAZO_MAXIMO_DIAS, { message: MENSAJES_FACTURACION.plazoRango })
  @Min(1, { message: MENSAJES_FACTURACION.plazoRango })
  @IsInt({ message: MENSAJES_FACTURACION.plazoRango })
  @IsOptional()
  plazoDias?: number;

  @ValidateNested()
  @Type(function () {
    return PlanCuotasDto;
  })
  @IsObject({ message: MENSAJES_FACTURACION.planObjeto })
  @IsOptional()
  planCuotas?: PlanCuotasDto | null;

  @IsISO8601({ strict: true }, { message: MENSAJES_EDICION.versionFormato })
  @IsDefined({ message: MENSAJES_EDICION.versionObligatoria })
  versionEsperada: string;
}
