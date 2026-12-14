import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { EstadoPromociones, SolicitudAutorizarPromociones } from '@almacenity/tipos';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { MENSAJES_CUENTAS_DTO } from '../cuentas/dto/cuentas.dto';
import { PromocionesService } from './promociones.service';

export class AutorizarPromocionesDto implements SolicitudAutorizarPromociones {
  @MaxLength(100, { message: MENSAJES_CUENTAS_DTO.version })
  @IsString({ message: MENSAJES_CUENTAS_DTO.version })
  @IsNotEmpty({ message: MENSAJES_CUENTAS_DTO.version })
  version: string;
}

@SoloSesion()
@Controller('seguridad/promociones')
export class PromocionesController {
  constructor(private readonly servicio: PromocionesService) {}

  @Get()
  consultar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<EstadoPromociones> {
    return this.servicio.consultar(usuario);
  }

  @Post('autorizar')
  @HttpCode(200)
  autorizar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: AutorizarPromocionesDto,
  ): Promise<EstadoPromociones> {
    return this.servicio.autorizar(usuario, solicitud.version);
  }

  @Post('retirar')
  @HttpCode(200)
  retirar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<EstadoPromociones> {
    return this.servicio.retirar(usuario);
  }
}
