import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ResultadoEntradaCentral } from '@almacenity/tipos';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { EntradaCentralDto } from './dto/entrada-central.dto';
import { EntradaCentralService } from './entrada-central.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

@Controller('seguridad/entrada')
export class EntradaCentralController {
  constructor(private readonly servicio: EntradaCentralService) {}

  @Publico()
  @LimiteOperacion('inicio_sesion')
  @IdentificadorLimite('correo_empresa')
  @Post()
  @HttpCode(200)
  async iniciar(
    @Body() solicitud: EntradaCentralDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<ResultadoEntradaCentral> {
    const realizada = await this.servicio.iniciar(solicitud, {
      hostname: peticion.hostname,
      origen: peticion.headers.origin,
      ip: peticion.ip ?? '',
      agente: peticion.headers['user-agent'],
      cookies: peticion.headers.cookie,
    });
    if (realizada.cookie) {
      respuesta.setHeader('Set-Cookie', realizada.cookie);
    }
    return realizada.respuesta;
  }
}
