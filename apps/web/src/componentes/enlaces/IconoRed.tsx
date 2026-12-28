import type { RedBienvenida } from '@almacenity/tipos';
import { Link2 } from 'lucide-react';
import { TAMANO_ICONO } from '../iconos';
import { TRAZOS_REDES } from './trazosRedes';

export function IconoRed({ red }: { red: RedBienvenida }) {
  const trazo = TRAZOS_REDES[red];
  if (!trazo) {
    return <Link2 size={TAMANO_ICONO.control} className="shrink-0" aria-hidden="true" />;
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={TAMANO_ICONO.control}
      height={TAMANO_ICONO.control}
      fill="currentColor"
      className="shrink-0"
      aria-hidden="true"
    >
      <path d={trazo} />
    </svg>
  );
}
