import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  CUSTODIAS_EXCEPCION_PAGO,
  ESTADOS_EXCEPCION_PAGO,
  MEDIOS_PAGO,
  type CustodiaExcepcionPago,
  type EstadoExcepcionPago,
  type FiltroExcepcionesPago,
  type MedioPago,
} from '@almacenity/tipos';
import { MENSAJES_EXCEPCION } from '../../dto/mensajes-finanzas';
import { MENSAJES_PAGINACION } from '../../../ventas/dto/mensajes-ventas';

function aNumero() {
  return Number;
}

export class ListarExcepcionesPagoDto implements FiltroExcepcionesPago {
  @IsIn(ESTADOS_EXCEPCION_PAGO, { message: MENSAJES_EXCEPCION.estadoValido })
  @IsOptional()
  estado?: EstadoExcepcionPago;

  @IsIn(MEDIOS_PAGO, { message: MENSAJES_EXCEPCION.medioValido })
  @IsOptional()
  medio?: MedioPago;

  @IsIn(CUSTODIAS_EXCEPCION_PAGO, { message: MENSAJES_EXCEPCION.custodiaValida })
  @IsOptional()
  custodia?: CustodiaExcepcionPago;

  @Min(1, { message: MENSAJES_PAGINACION.paginaMinima })
  @IsInt({ message: MENSAJES_PAGINACION.paginaMinima })
  @Type(aNumero)
  @IsOptional()
  pagina?: number;

  @Max(50, { message: MENSAJES_PAGINACION.porPaginaRango })
  @Min(1, { message: MENSAJES_PAGINACION.porPaginaRango })
  @IsInt({ message: MENSAJES_PAGINACION.porPaginaRango })
  @Type(aNumero)
  @IsOptional()
  porPagina?: number;
}
