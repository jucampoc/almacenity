import {
  Injectable,
  type CallHandler,
  type CanActivate,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { tap, type Observable } from 'rxjs';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';
import { ContadorVentana, leerLimiteEntero } from './contador-ventana';
import { verificarContador } from './fallos-por-ip';

export const VENTANA_PEDIDOS_MS = 60 * 60_000;
export const LIMITE_PEDIDOS_POR_DEFECTO = 30;

export function claveUsuario(contexto: ExecutionContext): string {
  const usuario = contexto.switchToHttp().getRequest<SolicitudAutenticada>().usuario;
  return usuario ? `usuario:${usuario.sub}` : '';
}

@Injectable()
export class RegistroPedidos extends ContadorVentana {
  constructor(configuracion: ConfigService) {
    super(
      leerLimiteEntero(configuracion, 'LIMITE_PEDIDOS_POR_HORA', LIMITE_PEDIDOS_POR_DEFECTO),
      VENTANA_PEDIDOS_MS,
    );
  }
}

@Injectable()
export class GuardPedidosPorCliente implements CanActivate {
  constructor(private readonly registro: RegistroPedidos) {}

  canActivate(contexto: ExecutionContext): boolean {
    return verificarContador(this.registro, contexto, claveUsuario(contexto));
  }
}

@Injectable()
export class InterceptorPedidos implements NestInterceptor {
  constructor(private readonly registro: RegistroPedidos) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const registro = this.registro;
    return siguiente.handle().pipe(
      tap(function () {
        registro.registrar(claveUsuario(contexto));
      }),
    );
  }
}
