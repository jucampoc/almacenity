import { mensajesDeError } from '../../api/cliente';

interface PropiedadesErroresApi {
  error: unknown;
}

export function ErroresApi({ error }: PropiedadesErroresApi) {
  if (!error) {
    return null;
  }
  return (
    <ul role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
      {mensajesDeError(error).map(function (mensaje) {
        return <li key={mensaje}>{mensaje}</li>;
      })}
    </ul>
  );
}
