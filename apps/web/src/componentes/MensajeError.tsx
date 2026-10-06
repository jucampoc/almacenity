import { mensajesDeError } from '../api/cliente';

interface PropiedadesMensajeError {
  error: unknown;
  alReintentar: () => void;
}

export function MensajeError({ error, alReintentar }: PropiedadesMensajeError) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl bg-red-50 p-4">
      <ul className="text-sm text-red-700">
        {mensajesDeError(error).map(function (mensaje) {
          return <li key={mensaje}>{mensaje}</li>;
        })}
      </ul>
      <button
        type="button"
        onClick={alReintentar}
        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700"
      >
        Reintentar
      </button>
    </div>
  );
}
