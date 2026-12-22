import { Info } from 'lucide-react';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { PLANES_APROBADOS } from './planes';

export function AvisoProvisional() {
  if (PLANES_APROBADOS) {
    return null;
  }
  return (
    <div className="flex items-start gap-3 rounded-lg bg-informacion-suave p-4 text-informacion-texto">
      <Info size={TAMANO_ICONO.nav} aria-hidden="true" className="shrink-0" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-cuerpo-destacado font-semibold">Precios y límites de ejemplo</p>
        <p className="text-cuerpo">
          Son una propuesta pendiente de aprobación. Pueden cambiar y todavía no se puede contratar
          ninguno de estos planes.
        </p>
      </div>
    </div>
  );
}
