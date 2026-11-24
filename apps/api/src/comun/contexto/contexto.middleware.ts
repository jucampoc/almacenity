import { Injectable, NestMiddleware } from '@nestjs/common';
import { ejecutarConContexto } from './contexto-peticion';

@Injectable()
export class ContextoMiddleware implements NestMiddleware {
  use(_solicitud: unknown, _respuesta: unknown, siguiente: () => void): void {
    ejecutarConContexto(siguiente);
  }
}
