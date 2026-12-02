import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const CANAL_INVITACIONES = Symbol('CANAL_INVITACIONES');

export interface CanalInvitaciones {
  enviar(telefono: string, enlace: string): Promise<void>;
}

export interface InvitacionEnviada {
  telefono: string;
  enlace: string;
}

export class CanalInvitacionesSimulado implements CanalInvitaciones {
  readonly enviadas: InvitacionEnviada[] = [];

  enviar(telefono: string, enlace: string): Promise<void> {
    this.enviadas.push({ telefono, enlace });
    return Promise.resolve();
  }
}

export function crearCanalInvitaciones(configuracion: ConfigService): CanalInvitaciones | null {
  if (configuracion.get<string>('NODE_ENV') === 'production') {
    return null;
  }
  return new CanalInvitacionesSimulado();
}

export const PROVEEDOR_CANAL_INVITACIONES: Provider = {
  provide: CANAL_INVITACIONES,
  inject: [ConfigService],
  useFactory: crearCanalInvitaciones,
};
