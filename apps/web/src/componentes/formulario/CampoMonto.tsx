import { Field } from '@astryxdesign/core/Field';
import { ErrorCampo } from './ErrorCampo';
import { CLASES_CONTROL } from './estilos';

interface PropiedadesCampoMonto {
  id: string;
  etiqueta: string;
  valor: string;
  error?: string;
  etiquetaSoloEnCelular?: boolean;
  deshabilitado?: boolean;
  opcional?: boolean;
  alCambiar: (valor: string) => void;
}

export function CampoMonto({
  id,
  etiqueta,
  valor,
  error,
  etiquetaSoloEnCelular = false,
  deshabilitado = false,
  opcional = false,
  alCambiar,
}: PropiedadesCampoMonto) {
  const idError = `${id}-error`;
  return (
    <Field
      label={etiqueta}
      inputID={id}
      isDisabled={deshabilitado}
      className={etiquetaSoloEnCelular ? 'md:[&_label]:sr-only' : undefined}
    >
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2 z-2 -translate-y-1/2 text-cuerpo text-texto-suave"
        >
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          required={!opcional}
          autoComplete="off"
          placeholder="0"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? idError : undefined}
          value={valor}
          disabled={deshabilitado}
          onChange={function (evento) {
            alCambiar(evento.target.value);
          }}
          className={`${CLASES_CONTROL} w-full pl-6 tabular-nums`}
        />
      </div>
      <ErrorCampo id={idError} mensaje={error} />
    </Field>
  );
}
