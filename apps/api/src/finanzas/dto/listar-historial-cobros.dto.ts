import { IsIn, IsOptional } from 'class-validator';
import {
  ESTADOS_PAGO_REGISTRADO,
  MEDIOS_PAGO,
  type EstadoPagoRegistrado,
  type FiltroHistorialCobros,
  type MedioPago,
} from '@almacenity/tipos';
import { ListarFacturasPorCobrarDto } from './listar-facturas-por-cobrar.dto';
import { MENSAJES_HISTORIAL_COBROS } from './mensajes-finanzas';

export class ListarHistorialCobrosDto
  extends ListarFacturasPorCobrarDto
  implements FiltroHistorialCobros
{
  @IsIn(MEDIOS_PAGO, { message: MENSAJES_HISTORIAL_COBROS.medioValido })
  @IsOptional()
  medio?: MedioPago;

  @IsIn(ESTADOS_PAGO_REGISTRADO, { message: MENSAJES_HISTORIAL_COBROS.estadoValido })
  @IsOptional()
  estado?: EstadoPagoRegistrado;
}
