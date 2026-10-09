import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { crearOpcionesLimites } from './limites';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: crearOpcionesLimites,
    }),
  ],
  exports: [ThrottlerModule],
})
export class LimitesModule {}
