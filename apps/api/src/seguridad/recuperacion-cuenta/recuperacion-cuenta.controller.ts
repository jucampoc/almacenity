import { Body, Controller, Header, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { RespuestaSolicitudEnviada, ResultadoRecuperacionCuenta } from '@almacenity/tipos';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { contextoCentralDe } from '../cuentas/central-cuentas.service';
import { CompletarRestablecimientoDto } from '../cuentas/dto/cuentas.dto';
import { ConfirmarRecuperacionDto, SolicitarRecuperacionDto } from './dto/recuperacion-cuenta.dto';
import { RecuperacionCuentaService } from './recuperacion-cuenta.service';

@LimiteOperacion('restablecimiento')
@Controller('seguridad/recuperacion-cuenta')
export class RecuperacionCuentaController {
  constructor(private readonly servicio: RecuperacionCuentaService) {}

  @Publico()
  @IdentificadorLimite('correo_empresa')
  @Post()
  @HttpCode(202)
  solicitar(
    @Body() solicitud: SolicitarRecuperacionDto,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.solicitar(solicitud, contextoCentralDe(peticion));
  }

  @Publico()
  @IdentificadorLimite('correo_empresa')
  @Post('confirmar')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  confirmar(
    @Body() solicitud: ConfirmarRecuperacionDto,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.confirmar(solicitud, contextoCentralDe(peticion));
  }

  @Publico()
  @Post('completar')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  completar(
    @Body() solicitud: CompletarRestablecimientoDto,
    @Req() peticion: Request,
  ): Promise<ResultadoRecuperacionCuenta> {
    return this.servicio.completar(solicitud, contextoCentralDe(peticion));
  }
}
