import { SetMetadata } from '@nestjs/common';

export const CLAVE_FLUJO_HEREDADO = 'flujoHeredadoNoConforme';

export interface FlujoHeredadoNoConforme {
  incumple: string[];
  reemplazo: string;
}

export function FlujoHeredado(incumple: string[], reemplazo: string) {
  const datos: FlujoHeredadoNoConforme = { incumple, reemplazo };
  return SetMetadata(CLAVE_FLUJO_HEREDADO, datos);
}
