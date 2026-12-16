import { Controller, Get, Header } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { RespuestaDisponibilidad, RespuestaVida } from '@almacenity/tipos';
import { Publico } from '../decoradores/publico.decorator';
import { LIMITE_GENERAL } from '../limites/limites';
import { SaludService } from './salud.service';

@Publico()
@SkipThrottle({ [LIMITE_GENERAL]: true })
@Controller('salud')
export class SaludController {
  constructor(private readonly salud: SaludService) {}

  @Header('Cache-Control', 'no-store')
  @Get('vida')
  vida(): RespuestaVida {
    return { estado: 'vivo' };
  }

  @Header('Cache-Control', 'no-store')
  @Get('disponibilidad')
  disponibilidad(): Promise<RespuestaDisponibilidad> {
    return this.salud.disponibilidad();
  }
}
