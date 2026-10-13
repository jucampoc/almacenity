import { Controller, Get } from '@nestjs/common';
import type { ConfiguracionPublica } from '@almacenity/tipos';
import { Publico } from '../decoradores/publico.decorator';
import { LimitePublico } from '../limites/limites';
import { ConfiguracionService } from './configuracion.service';

@Publico()
@LimitePublico()
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly servicio: ConfiguracionService) {}

  @Get('publica')
  obtenerPublica(): ConfiguracionPublica {
    return this.servicio.obtenerPublica();
  }
}
