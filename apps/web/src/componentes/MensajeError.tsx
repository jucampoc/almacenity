import { RefreshCw, TriangleAlert } from 'lucide-react';
import { mensajesDeError } from '../api/cliente';
import { CLASES_BOTON_SECUNDARIO } from './formulario/estilos';
import { TAMANO_ICONO } from './iconos';

interface PropiedadesMensajeError {
  error: unknown;
  alReintentar: () => void;
}

export function MensajeError({ error, alReintentar }: PropiedadesMensajeError) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <TriangleAlert size={TAMANO_ICONO.vacio} className="text-error" aria-hidden="true" />
      <ul className="text-cuerpo text-texto">
        {mensajesDeError(error).map(function (mensaje) {
          return <li key={mensaje}>{mensaje}</li>;
        })}
      </ul>
      <button type="button" onClick={alReintentar} className={CLASES_BOTON_SECUNDARIO}>
        <RefreshCw size={TAMANO_ICONO.control} aria-hidden="true" />
        Reintentar
      </button>
    </div>
  );
}
