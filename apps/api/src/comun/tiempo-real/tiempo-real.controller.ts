import { Controller, Req, Sse, UnauthorizedException, type MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { Permiso } from '../decoradores/permiso.decorator';
import { MENSAJE_SESION_INVALIDA } from '../mensajes';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';
import { TiempoRealService } from './tiempo-real.service';

@Controller('tiempo-real')
export class TiempoRealController {
  constructor(private readonly servicio: TiempoRealService) {}

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  @Sse('eventos')
  eventos(@Req() solicitud: SolicitudAutenticada): Observable<MessageEvent> {
    if (!solicitud.usuario || !solicitud.sesionCuenta) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return this.servicio.conectar(solicitud.usuario, solicitud.sesionCuenta);
  }
}
