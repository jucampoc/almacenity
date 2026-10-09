import { Etiqueta } from './Etiqueta';

interface PropiedadesEtiquetaEstado {
  activo: boolean;
}

export function EtiquetaEstado({ activo }: PropiedadesEtiquetaEstado) {
  return (
    <Etiqueta variante={activo ? 'exito' : 'neutra'}>{activo ? 'Activo' : 'Inactivo'}</Etiqueta>
  );
}
