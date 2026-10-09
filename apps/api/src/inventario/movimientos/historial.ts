import { BadRequestException } from '@nestjs/common';
import { diaSiguiente, inicioDelDia } from '../../comun/fechas/zona-horaria';

export interface PosicionCursor {
  fecha: Date;
  id: number;
}

export interface RangoFechas {
  gte?: Date;
  lt?: Date;
}

const MENSAJE_CURSOR_INVALIDO = 'El cursor no es válido';
const PATRON_CURSOR = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([1-9]\d{0,9})$/;

export function codificarCursor(posicion: PosicionCursor): string {
  return Buffer.from(`${posicion.fecha.toISOString()}|${posicion.id}`, 'utf8').toString(
    'base64url',
  );
}

export function decodificarCursor(cursor: string): PosicionCursor {
  const coincidencia = PATRON_CURSOR.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  if (!coincidencia) {
    throw new BadRequestException(MENSAJE_CURSOR_INVALIDO);
  }
  const fecha = new Date(coincidencia[1]);
  const id = Number(coincidencia[2]);
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString() !== coincidencia[1]) {
    throw new BadRequestException(MENSAJE_CURSOR_INVALIDO);
  }
  return { fecha, id };
}

export function paginar<T extends PosicionCursor>(
  filas: T[],
  limite: number,
): { pagina: T[]; siguienteCursor: string | null } {
  if (filas.length <= limite) {
    return { pagina: filas, siguienteCursor: null };
  }
  const pagina = filas.slice(0, limite);
  return { pagina, siguienteCursor: codificarCursor(pagina[pagina.length - 1]) };
}

export function rangoFechas(desde?: string, hasta?: string): RangoFechas {
  if (desde && hasta && desde > hasta) {
    throw new BadRequestException('La fecha desde no puede ser posterior a la fecha hasta');
  }
  const rango: RangoFechas = {};
  if (desde) {
    rango.gte = inicioDelDia(desde);
  }
  if (hasta) {
    rango.lt = inicioDelDia(diaSiguiente(hasta));
  }
  return rango;
}
