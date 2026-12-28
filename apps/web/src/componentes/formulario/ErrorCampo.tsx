import { CircleAlert } from 'lucide-react';
import { TAMANO_ICONO } from '../iconos';
import { CLASES_ERROR_CAMPO } from './estilos';

interface PropiedadesErrorCampo {
  id: string;
  mensaje?: string;
}

export function ErrorCampo({ id, mensaje }: PropiedadesErrorCampo) {
  if (!mensaje) {
    return null;
  }
  return (
    <p id={id} className={`${CLASES_ERROR_CAMPO} pt-1`}>
      <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
      {mensaje}
    </p>
  );
}
