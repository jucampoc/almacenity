import { Banner } from '@astryxdesign/core/Banner';
import { RefreshCw } from 'lucide-react';
import { mensajesDeError } from '../api/cliente';
import { Boton } from './formulario/Boton';

interface PropiedadesMensajeError {
  error: unknown;
  alReintentar: () => void;
}

export function MensajeError({ error, alReintentar }: PropiedadesMensajeError) {
  return (
    <div role="alert">
      <Banner
        status="error"
        title={
          <ul>
            {mensajesDeError(error).map(function (mensaje) {
              return <li key={mensaje}>{mensaje}</li>;
            })}
          </ul>
        }
        endContent={
          <Boton icono={RefreshCw} onClick={alReintentar}>
            Reintentar
          </Boton>
        }
      />
    </div>
  );
}
