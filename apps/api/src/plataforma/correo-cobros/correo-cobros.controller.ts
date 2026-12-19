import { Body, Controller, Get, Header, HttpCode, Post, Req } from '@nestjs/common';
import type { EstadoCorreoCobros, PruebaCorreoCobros } from '@almacenity/tipos';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { CorreoCobrosService } from './correo-cobros.service';
import { ConfirmarPruebaCorreoDto } from './dto/confirmar-prueba-correo.dto';

@ControladorPlataforma()
@Controller('plataforma/correo-cobros')
export class CorreoCobrosController {
  constructor(private readonly correo: CorreoCobrosService) {}

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Header('Cache-Control', 'no-store')
  @Get()
  estado(): Promise<EstadoCorreoCobros> {
    return this.correo.estado();
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post('prueba')
  @HttpCode(200)
  solicitar(@Req() solicitud: SolicitudPlataforma): Promise<PruebaCorreoCobros> {
    return this.correo.solicitar(solicitud.sesionPlataforma as SesionPlataformaActual);
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post('prueba/confirmacion')
  @HttpCode(200)
  confirmar(
    @Body() cuerpo: ConfirmarPruebaCorreoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<EstadoCorreoCobros> {
    return this.correo.confirmar(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      cuerpo.codigo,
    );
  }
}
