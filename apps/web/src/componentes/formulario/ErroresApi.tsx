import { CircleAlert } from 'lucide-react';
import { mensajesDeError } from '../../api/cliente';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesErroresApi {
  error: unknown;
}

export function ErroresApi({ error }: PropiedadesErroresApi) {
  if (!error) {
    return null;
  }
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-md bg-error-suave px-4 py-3 text-cuerpo text-error-texto"
    >
      <CircleAlert size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      <ul>
        {mensajesDeError(error).map(function (mensaje) {
          return <li key={mensaje}>{mensaje}</li>;
        })}
      </ul>
    </div>
  );
}
