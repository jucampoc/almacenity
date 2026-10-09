import { Injectable, type ExecutionContext } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';

export function mensajeDemasiadosIntentos(segundos: number): string {
  return `Demasiados intentos. Intenta de nuevo en ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}.`;
}

@Injectable()
export class GuardLimites extends ThrottlerGuard {
  protected throwThrottlingException(
    contexto: ExecutionContext,
    detalle: ThrottlerLimitDetail,
  ): Promise<void> {
    const segundos = Math.max(1, detalle.timeToBlockExpire);
    const { res } = this.getRequestResponse(contexto);
    this.setResponseHeader(res, 'Retry-After', segundos);
    return Promise.reject(new ThrottlerException(mensajeDemasiadosIntentos(segundos)));
  }
}
