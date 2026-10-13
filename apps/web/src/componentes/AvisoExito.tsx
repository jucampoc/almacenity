import { CircleCheck } from 'lucide-react';
import { TAMANO_ICONO } from './iconos';

interface PropiedadesAvisoExito {
  mensaje: string;
}

export function AvisoExito({ mensaje }: PropiedadesAvisoExito) {
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-md bg-exito-suave px-4 py-3 text-cuerpo text-exito-texto"
    >
      <CircleCheck size={TAMANO_ICONO.control} className="shrink-0" aria-hidden="true" />
      {mensaje}
    </p>
  );
}
