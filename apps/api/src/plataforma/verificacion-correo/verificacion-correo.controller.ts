import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ControladorPlataforma,
  SinSesionPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import { VerificarCorreoDto } from './dto/verificar-correo.dto';
import type { ResultadoConsumoVerificacion } from './consumo-verificacion-correo.service';
import { VerificacionCorreoService } from './verificacion-correo.service';
import { LimiteOperacion } from '../../comun/decoradores/limite-operacion.decorator';

@ControladorPlataforma()
@Controller('plataforma/verificacion-correo')
export class VerificacionCorreoController {
  constructor(private readonly verificacion: VerificacionCorreoService) {}

  @SinSesionPlataforma()
  @LimiteOperacion('sesion_operador')
  @Post()
  @HttpCode(200)
  verificar(@Body() cuerpo: VerificarCorreoDto): Promise<ResultadoConsumoVerificacion> {
    return this.verificacion.verificar(cuerpo.token);
  }
}
