import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type {
  SolicitudConfirmarRecuperacion,
  SolicitudRecuperacionCuenta,
} from '@almacenity/tipos';
import { RestablecimientoPropioDto } from '../../cuentas/dto/cuentas.dto';
import { ReglasCodigoVerificacion } from '../../registro-clientes/dto/registro-clientes.dto';

const MENSAJE_CODIGO_GUARDADO = 'El código de recuperación guardado no es válido';

export class SolicitarRecuperacionDto
  extends RestablecimientoPropioDto
  implements SolicitudRecuperacionCuenta {}

export class ConfirmarRecuperacionDto
  extends SolicitarRecuperacionDto
  implements SolicitudConfirmarRecuperacion
{
  @ReglasCodigoVerificacion()
  codigo: string;

  @MaxLength(40, { message: MENSAJE_CODIGO_GUARDADO })
  @IsNotEmpty({ message: MENSAJE_CODIGO_GUARDADO })
  @IsString({ message: MENSAJE_CODIGO_GUARDADO })
  @IsOptional()
  codigoGuardado?: string;
}
