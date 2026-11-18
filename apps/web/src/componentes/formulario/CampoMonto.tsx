import { CircleAlert } from 'lucide-react';
import { TAMANO_ICONO } from '../iconos';
import { CLASES_CONTROL, CLASES_ERROR_CAMPO, CLASES_ETIQUETA } from './estilos';

interface PropiedadesCampoMonto {
  id: string;
  etiqueta: string;
  valor: string;
  error?: string;
  claseEtiqueta?: string;
  deshabilitado?: boolean;
  alCambiar: (valor: string) => void;
}

export function CampoMonto({
  id,
  etiqueta,
  valor,
  error,
  claseEtiqueta = '',
  deshabilitado = false,
  alCambiar,
}: PropiedadesCampoMonto) {
  const idError = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={`${CLASES_ETIQUETA} ${claseEtiqueta}`}>
        {etiqueta}
      </label>
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-cuerpo text-texto-suave"
        >
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          required
          autoComplete="off"
          placeholder="0"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? idError : undefined}
          value={valor}
          disabled={deshabilitado}
          onChange={function (evento) {
            alCambiar(evento.target.value);
          }}
          className={`${CLASES_CONTROL} w-full pl-8 tabular-nums`}
        />
      </div>
      {error && (
        <p id={idError} className={CLASES_ERROR_CAMPO}>
          <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
