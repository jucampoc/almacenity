import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { TAMANO_ICONO } from './iconos';

interface PropiedadesEstadoVacio {
  mensaje: string;
  accion?: ReactNode;
}

export function EstadoVacio({ mensaje, accion }: PropiedadesEstadoVacio) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <Inbox size={TAMANO_ICONO.vacio} className="text-texto-suave" aria-hidden="true" />
      <p className="text-cuerpo text-texto-suave">{mensaje}</p>
      {accion}
    </div>
  );
}
