import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { SeguridadController } from './seguridad.controller';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: function (configuracion: ConfigService) {
        return {
          secret: configuracion.getOrThrow<string>('JWT_SECRETO'),
          signOptions: {
            expiresIn: configuracion.getOrThrow<JwtSignOptions['expiresIn']>('JWT_EXPIRACION'),
          },
        };
      },
    }),
  ],
  controllers: [SeguridadController],
  providers: [SeguridadService, SeguridadRepository],
  exports: [SeguridadService],
})
export class SeguridadModule {}
