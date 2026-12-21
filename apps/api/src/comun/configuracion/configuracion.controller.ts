import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { AccesoDelHost, ConfiguracionPublica } from '@almacenity/tipos';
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

@Publico()
@LimitePublico()
@Controller('configuracion')
export class AccesoController {
  constructor(private readonly servicio: ConfiguracionService) {}

  @Get('acceso')
  obtenerAcceso(@Req() solicitud: Request): AccesoDelHost {
    return this.servicio.obtenerAcceso(solicitud.hostname);
  }
}
