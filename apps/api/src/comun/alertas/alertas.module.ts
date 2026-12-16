import { Global, Module } from '@nestjs/common';
import { AlertasService } from './alertas.service';

@Global()
@Module({ providers: [AlertasService], exports: [AlertasService] })
export class AlertasModule {}
