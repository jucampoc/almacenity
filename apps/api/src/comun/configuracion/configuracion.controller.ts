import { Controller, Get, UseGuards } from '@nestjs/common';
import type { ConfiguracionPublica } from '@almacenity/tipos';
import { Publico } from '../decoradores/publico.decorator';
import { EmpresaDelHost } from '../empresa-publica/empresa-publica.decorator';
import { EmpresaPublicaGuard } from '../empresa-publica/empresa-publica.guard';
import type { EmpresaPublica } from '../empresa-publica/empresa-publica.repository';
import { LimitePublico } from '../limites/limites';
import { ConfiguracionService } from './configuracion.service';

@Publico()
@LimitePublico()
@UseGuards(EmpresaPublicaGuard)
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly servicio: ConfiguracionService) {}

  @Get('publica')
  obtenerPublica(@EmpresaDelHost() empresa: EmpresaPublica): ConfiguracionPublica {
    return this.servicio.obtenerPublica(empresa);
  }
}

