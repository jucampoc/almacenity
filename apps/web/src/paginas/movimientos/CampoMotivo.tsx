import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';

interface PropiedadesCampoMotivo {
  id: string;
  valor: string;
  sugerencias: string[];
  error?: string;
  alCambiar: (valor: string) => void;
}

export function CampoMotivo({ id, valor, sugerencias, error, alCambiar }: PropiedadesCampoMotivo) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={CLASES_ETIQUETA}>
        Motivo
      </label>
      <div role="group" aria-label="Sugerencias de motivo" className="flex flex-wrap gap-2">
        {sugerencias.map(function (sugerencia) {
          return (
            <button
              key={sugerencia}
              type="button"
              onClick={function () {
                alCambiar(sugerencia);
              }}
              className="rounded-full border border-borde-interactivo bg-superficie px-3 py-1.5 text-cuerpo-pequeno text-texto hover:bg-fondo"
            >
              {sugerencia}
            </button>
          );
        })}
      </div>
      <input
        id={id}
        maxLength={300}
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
