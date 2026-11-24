import {
  Inject,
  Injectable,
  type CallHandler,
  type CanActivate,
  type ExecutionContext,
  type NestInterceptor,
  type Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { tap, type Observable } from 'rxjs';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';
import { ContadorVentana, leerLimiteEntero } from './contador-ventana';
import { verificarContador } from './fallos-por-ip';

export const VENTANA_PEDIDOS_MS = 60 * 60_000;
export const LIMITE_PEDIDOS_POR_DEFECTO = 30;
export const LIMITE_PEDIDOS_EMPLEADO_POR_DEFECTO = 120;

export function claveUsuario(contexto: ExecutionContext): string {
  const usuario = contexto.switchToHttp().getRequest<SolicitudAutenticada>().usuario;
  return usuario ? `empresa:${usuario.empresaId}|usuario:${usuario.sub}` : '';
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
export class RegistroPedidosEmpleado extends ContadorVentana {
  constructor(configuracion: ConfigService) {
    super(
      leerLimiteEntero(
        configuracion,
        'LIMITE_PEDIDOS_EMPLEADO_POR_HORA',
        LIMITE_PEDIDOS_EMPLEADO_POR_DEFECTO,
      ),
      VENTANA_PEDIDOS_MS,
    );
  }
}

function crearGuardPorUsuario(Registro: Type<ContadorVentana>): Type<CanActivate> {
  @Injectable()
  class GuardPorUsuario implements CanActivate {
    constructor(@Inject(Registro) private readonly registro: ContadorVentana) {}

    canActivate(contexto: ExecutionContext): boolean {
      return verificarContador(this.registro, contexto, claveUsuario(contexto));
    }
  }
  return GuardPorUsuario;
}

function crearInterceptorPorUsuario(Registro: Type<ContadorVentana>): Type<NestInterceptor> {
  @Injectable()
  class InterceptorPorUsuario implements NestInterceptor {
    constructor(@Inject(Registro) private readonly registro: ContadorVentana) {}

    intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
      const registro = this.registro;
      return siguiente.handle().pipe(
        tap(function () {
          registro.registrar(claveUsuario(contexto));
        }),
      );
    }
  }
  return InterceptorPorUsuario;
}

export const GuardPedidosPorCliente = crearGuardPorUsuario(RegistroPedidos);
export const InterceptorPedidos = crearInterceptorPorUsuario(RegistroPedidos);
export const GuardPedidosEmpleado = crearGuardPorUsuario(RegistroPedidosEmpleado);
export const InterceptorPedidosEmpleado = crearInterceptorPorUsuario(RegistroPedidosEmpleado);
