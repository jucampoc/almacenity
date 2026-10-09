import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { crearOpcionesLimites } from './limites';
import { RegistroFallos } from './registro-fallos';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: crearOpcionesLimites,
    }),
  ],
  providers: [RegistroFallos],
  exports: [ThrottlerModule, RegistroFallos],
})
export class LimitesModule {}
