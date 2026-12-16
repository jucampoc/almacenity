import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { esperasDeLimites } from '../../comun/configuracion/esperas-postgresql';
import { ConexionPlataformaService } from './conexion-plataforma.service';

@Injectable()
export class ConexionLimitesService extends ConexionPlataformaService {
  constructor(configuracion: ConfigService) {
    super(configuracion, esperasDeLimites(configuracion));
  }
}
