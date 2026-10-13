import type { Ref } from 'react';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';

interface PropiedadesCampoEntero {
  id: string;
  etiqueta: string;
  valor: string;
  error?: string;
  referencia: Ref<HTMLInputElement>;
  alCambiar: (valor: string) => void;
}

export function CampoEntero({
  id,
  etiqueta,
  valor,
  error,
  referencia,
  alCambiar,
}: PropiedadesCampoEntero) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={`${CLASES_ETIQUETA} md:sr-only`}>
        {etiqueta}
      </label>
      <input
        ref={referencia}
        id={id}
        inputMode="numeric"
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={valor}
        onChange={function (evento) {
          alCambiar(evento.target.value);
        }}
        className={CLASES_CONTROL}
      />
      {error && (
        <p id={`${id}-error`} className="text-cuerpo-pequeno text-error-texto">
          {error}
        </p>
      )}
    </div>
  );
}
