import { CLASES_CONTROL, CLASES_ETIQUETA } from './estilos';

interface PropiedadesCampoMonto {
  id: string;
  etiqueta: string;
  valor: string;
  error?: string;
  claseEtiqueta?: string;
  alCambiar: (valor: string) => void;
}

export function CampoMonto({
  id,
  etiqueta,
  valor,
  error,
  claseEtiqueta = '',
  alCambiar,
}: PropiedadesCampoMonto) {
  const idError = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={`${CLASES_ETIQUETA} ${claseEtiqueta}`}>
        {etiqueta}
      </label>
      <input
        id={id}
        inputMode="decimal"
        required
        autoComplete="off"
        placeholder="0"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? idError : undefined}
        value={valor}
        onChange={function (evento) {
          alCambiar(evento.target.value);
        }}
        className={CLASES_CONTROL}
      />
      {error && (
        <p id={idError} className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
