import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertasService } from './alertas.service';
import { crearDestinoAlertas, DESTINO_ALERTAS } from './destino-alertas';

@Global()
@Module({
  providers: [
    { provide: DESTINO_ALERTAS, inject: [ConfigService], useFactory: crearDestinoAlertas },
    AlertasService,
  ],
  exports: [AlertasService],
})
export class AlertasModule {}
