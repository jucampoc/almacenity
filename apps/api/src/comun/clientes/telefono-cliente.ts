import { ConflictException, Logger } from '@nestjs/common';
import type { OperacionRechazoTelefono } from '../../generated/prisma/client';

export const MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE =
  'No se pudo guardar el perfil con ese teléfono. Revisa el número o usa otro.';

export interface RechazoTelefono {
  telefono: string;
  clienteId: number | null;
  operacion: OperacionRechazoTelefono;
  realizadoPorId: number | null;
}

export class TelefonoClienteNoDisponibleException extends ConflictException {
  constructor(
    readonly telefono: string,
    readonly clienteId: number | null,
  ) {
    super(MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE);
  }
}

const registro = new Logger('TelefonoCliente');

export async function conRechazoRegistrado<T>(
  operacion: OperacionRechazoTelefono,
  realizadoPorId: number | null,
  guardar: (rechazo: RechazoTelefono) => Promise<void>,
  tarea: () => Promise<T>,
): Promise<T> {
  try {
    return await tarea();
  } catch (error) {
    if (error instanceof TelefonoClienteNoDisponibleException) {
      try {
        await guardar({
          telefono: error.telefono,
          clienteId: error.clienteId,
          operacion,
          realizadoPorId,
        });
      } catch {
        registro.warn('No se pudo guardar el detalle interno de un teléfono rechazado.');
      }
    }
    throw error;
  }
}
