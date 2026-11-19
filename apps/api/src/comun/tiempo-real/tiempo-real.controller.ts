import { Controller, Headers, Sse, type MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { Permiso } from '../decoradores/permiso.decorator';
import { UsuarioActual } from '../decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../tipos/solicitud-autenticada';
import { TiempoRealService } from './tiempo-real.service';

function tokenDe(autorizacion: string | undefined): string {
  return (autorizacion ?? '').split(' ')[1] ?? '';
}

@Controller('tiempo-real')
export class TiempoRealController {
  constructor(private readonly servicio: TiempoRealService) {}

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  @Sse('eventos')
  eventos(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Headers('authorization') autorizacion: string | undefined,
  ): Observable<MessageEvent> {
    return this.servicio.conectar(usuario, tokenDe(autorizacion));
  }
}
