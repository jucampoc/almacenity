import { Banner } from '@astryxdesign/core/Banner';
import { mensajesDeError } from '../../api/cliente';

interface PropiedadesErroresApi {
  error: unknown;
}

export function ErroresApi({ error }: PropiedadesErroresApi) {
  if (!error) {
    return null;
  }
  return (
    <Banner
      role="alert"
      status="error"
      title={
        <ul>
          {mensajesDeError(error).map(function (mensaje) {
            return <li key={mensaje}>{mensaje}</li>;
          })}
        </ul>
      }
    />
  );
}
