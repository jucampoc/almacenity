import { IsDefined, IsISO8601, IsString, Matches } from 'class-validator';
import type { FiltroReporteVentas } from '@almacenity/tipos';
import { MENSAJES_REPORTE_VENTAS } from '../../dto/mensajes-finanzas';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export class ReporteVentasDto implements FiltroReporteVentas {
  @IsISO8601({ strict: true }, { message: MENSAJES_REPORTE_VENTAS.desdeInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_REPORTE_VENTAS.desdeFormato })
  @IsString({ message: MENSAJES_REPORTE_VENTAS.desdeFormato })
  @IsDefined({ message: MENSAJES_REPORTE_VENTAS.desdeObligatoria })
  desde: string;

  @IsISO8601({ strict: true }, { message: MENSAJES_REPORTE_VENTAS.hastaInvalida })
  @Matches(PATRON_FECHA, { message: MENSAJES_REPORTE_VENTAS.hastaFormato })
  @IsString({ message: MENSAJES_REPORTE_VENTAS.hastaFormato })
  @IsDefined({ message: MENSAJES_REPORTE_VENTAS.hastaObligatoria })
  hasta: string;
}
