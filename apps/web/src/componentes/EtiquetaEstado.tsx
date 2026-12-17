import { CircleCheck, CircleX } from 'lucide-react';
import { Etiqueta } from './Etiqueta';

interface PropiedadesEtiquetaEstado {
  activo: boolean;
}

export function EtiquetaEstado({ activo }: PropiedadesEtiquetaEstado) {
  return (
    <Etiqueta variante={activo ? 'exito' : 'neutra'} icono={activo ? CircleCheck : CircleX}>
      {activo ? 'Activo' : 'Inactivo'}
    </Etiqueta>
  );
}
