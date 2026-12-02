import { ServiceUnavailableException } from '@nestjs/common';
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from './autenticacion/mensajes-plataforma';

export async function disponible<T>(operacion: () => Promise<T>): Promise<T> {
  try {
    return await operacion();
  } catch {
    throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
  }
}
