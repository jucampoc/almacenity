import { CircleCheck, CircleX, Clock } from 'lucide-react';
import { Etiqueta } from './Etiqueta';

interface PropiedadesEtiquetaEstado {
  activo: boolean;
  pendienteActivacion?: boolean;
}

export function EtiquetaEstado({ activo, pendienteActivacion = false }: PropiedadesEtiquetaEstado) {
  if (pendienteActivacion) {
    return (
      <Etiqueta variante="informacion" icono={Clock}>
        Invitación pendiente
      </Etiqueta>
    );
  }
  return (
    <Etiqueta variante={activo ? 'exito' : 'neutra'} icono={activo ? CircleCheck : CircleX}>
      {activo ? 'Activo' : 'Inactivo'}
    </Etiqueta>
  );
}
