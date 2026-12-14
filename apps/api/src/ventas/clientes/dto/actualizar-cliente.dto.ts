import { Transform } from 'class-transformer';
import { IsOptional } from 'class-validator';
import type { SolicitudActualizarCliente } from '@almacenity/tipos';
import { ReglasCorreo } from '../../../seguridad/cuentas/dto/cuentas.dto';
import { ReglasDireccion, ReglasNombre, ReglasTelefono } from '../../../seguridad/dto/reglas-datos';
import { limpiarTelefono } from './crear-cliente.dto';

export class ActualizarClienteDto implements SolicitudActualizarCliente {
  @ReglasNombre()
  @IsOptional()
  nombre?: string;

  @ReglasTelefono()
  @Transform(limpiarTelefono)
  @IsOptional()
  telefono?: string;

  @ReglasDireccion()
  @IsOptional()
  direccion?: string;

  @ReglasCorreo()
  @IsOptional()
  correoContacto?: string | null;
}
