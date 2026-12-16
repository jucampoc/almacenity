import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type {
  CondicionesRegistroCliente,
  RespuestaSolicitudEnviada,
  ResultadoActivacion,
} from '@almacenity/tipos';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { contextoCentralDe } from '../cuentas/central-cuentas.service';
import { RegistroCuentaClienteDto, VerificarRegistroClienteDto } from './dto/registro-clientes.dto';
import { RegistroClientesService } from './registro-clientes.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

@Controller('seguridad/registro-cliente')
export class RegistroClientesController {
  constructor(private readonly servicio: RegistroClientesService) {}

  @Publico()
  @Post('condiciones')
  @HttpCode(200)
  condiciones(@Req() peticion: Request): CondicionesRegistroCliente {
    return this.servicio.condiciones(contextoCentralDe(peticion));
  }

  @Publico()
  @LimiteOperacion('registro')
  @IdentificadorLimite('correo_empresa')
  @Post()
  @HttpCode(202)
  registrar(
    @Body() solicitud: RegistroCuentaClienteDto,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.registrar(solicitud, contextoCentralDe(peticion));
  }

  @Publico()
  @LimiteOperacion('registro')
  @IdentificadorLimite('correo_empresa')
  @Post('verificar')
  @HttpCode(200)
  async verificar(
    @Body() solicitud: VerificarRegistroClienteDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<ResultadoActivacion> {
    const realizada = await this.servicio.verificar(solicitud, contextoCentralDe(peticion));
    if (realizada.cookie) {
      respuesta.setHeader('Set-Cookie', realizada.cookie);
    }
    return realizada.respuesta;
  }
}
