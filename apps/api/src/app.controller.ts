import { Controller, Get } from '@nestjs/common';
import { AppService, RespuestaSalud } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly servicio: AppService) {}

  @Get('salud')
  consultarSalud(): Promise<RespuestaSalud> {
    return this.servicio.consultarSalud();
  }
}
