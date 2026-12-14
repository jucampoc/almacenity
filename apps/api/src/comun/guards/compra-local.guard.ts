import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { dominioCentralConfigurado } from '../configuracion/compra-central';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';

export const MENSAJE_COMPRA_SOLO_CENTRAL =
  'Para comprar o crear tu cuenta, elige «Continuar compra» en el carrito de la tienda. Si no está disponible, inténtalo más tarde.';

@Injectable()
export class CompraLocalGuard implements CanActivate {
  constructor(private readonly configuracion: ConfigService) {}

  canActivate(contexto: ExecutionContext): boolean {
    const solicitud = contexto.switchToHttp().getRequest<SolicitudAutenticada>();
    if (dominioCentralConfigurado(this.configuracion) && !solicitud.sesionCuenta) {
      throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CENTRAL);
    }
    return true;
  }
}
