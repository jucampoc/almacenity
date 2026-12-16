import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { DatosActivacion, ResultadoActivacion } from '@almacenity/tipos';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { ActivacionService } from './activacion.service';
import { contextoCentralDe } from './central-cuentas.service';
import { ActivarCuentaDto, EnlaceCuentaDto } from './dto/cuentas.dto';
import { LimiteOperacion } from '../../comun/decoradores/limite-operacion.decorator';

@LimiteOperacion('activacion')
@Controller('seguridad/activacion')
export class ActivacionController {
  constructor(private readonly servicio: ActivacionService) {}

  @Publico()
  @Post('consultar')
  @HttpCode(200)
  consultar(
    @Body() solicitud: EnlaceCuentaDto,
    @Req() peticion: Request,
  ): Promise<DatosActivacion> {
    return this.servicio.consultar(solicitud, contextoCentralDe(peticion));
  }

  @Publico()
  @Post()
  @HttpCode(200)
  async aceptar(
    @Body() solicitud: ActivarCuentaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<ResultadoActivacion> {
    const realizada = await this.servicio.aceptar(solicitud, contextoCentralDe(peticion));
    if (realizada.cookie) {
      respuesta.setHeader('Set-Cookie', realizada.cookie);
    }
    return realizada.respuesta;
  }
}
