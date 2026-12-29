import { CircleAlert } from 'lucide-react';
import { CLASES_CONTROL, CLASES_ERROR_CAMPO, CLASES_ETIQUETA } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesCampoDescuento {
  id: string;
  etiqueta?: string;
  valor: string;
  error?: string;
  deshabilitado?: boolean;
  alCambiar: (valor: string) => void;
}

export function CampoDescuento({
  id,
  etiqueta = 'Descuento (opcional)',
  valor,
  error,
  deshabilitado = false,
  alCambiar,
}: PropiedadesCampoDescuento) {
  const idError = `${id}-error`;
  const idAyuda = `${id}-ayuda`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={CLASES_ETIQUETA}>
        {etiqueta}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${idAyuda} ${idError}` : idAyuda}
          value={valor}
          disabled={deshabilitado}
          onChange={function (evento) {
            alCambiar(evento.target.value);
          }}
          className={`${CLASES_CONTROL} w-full pr-9 tabular-nums`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-cuerpo text-texto-suave"
        >
          %
        </span>
      </div>
      <p id={idAyuda} className="text-cuerpo-pequeno text-texto-suave">
        De 0 a 100. Vacío o 0 significa sin descuento.
      </p>
      {error && (
        <p id={idError} className={CLASES_ERROR_CAMPO}>
          <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
