import { Controller, Get } from '@nestjs/common';
import { Publico } from './comun/decoradores/publico.decorator';
import { AppService, RespuestaSalud } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly servicio: AppService) {}

  @Publico()
  @Get('salud')
  consultarSalud(): Promise<RespuestaSalud> {
    return this.servicio.consultarSalud();
  }
}
