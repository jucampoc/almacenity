import { Info, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { CLASES_BOTON_TEXTO } from './formulario/estilos';
import { TAMANO_ICONO } from './iconos';

interface PropiedadesEtiquetaConAyuda {
  etiqueta: string;
  tema: string;
  explicacion: string;
}

export function EtiquetaConAyuda({ etiqueta, tema, explicacion }: PropiedadesEtiquetaConAyuda) {
  const [abierta, asignarAbierta] = useState(false);
  const idExplicacion = useId();
  const boton = useRef<HTMLButtonElement>(null);

  function cerrar() {
    asignarAbierta(false);
    boton.current?.focus();
  }

  function alTeclear(evento: KeyboardEvent<HTMLSpanElement>) {
    if (evento.key === 'Escape' && abierta) {
      evento.stopPropagation();
      cerrar();
    }
  }

  return (
    <span className="flex flex-col" onKeyDown={alTeclear}>
      <span className="flex items-center gap-1">
        <span>{etiqueta}</span>
        <button
          ref={boton}
          type="button"
          aria-label={`Información sobre ${tema}`}
          aria-expanded={abierta}
          aria-controls={abierta ? idExplicacion : undefined}
          onClick={function () {
            asignarAbierta(!abierta);
          }}
          className="-my-3 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full text-texto-suave hover:text-primario"
        >
          <Info size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
        </button>
      </span>
      {abierta && (
        <span
          id={idExplicacion}
          role="note"
          aria-label={`Qué significa ${tema}`}
          className="mt-1 flex flex-col gap-1 rounded-md border border-borde bg-fondo px-3 pt-2 text-cuerpo-pequeno font-normal break-words text-texto motion-safe:animate-aparecer motion-reduce:animate-none"
        >
          <span>{explicacion}</span>
          <button
            type="button"
            onClick={cerrar}
            aria-label={`Cerrar información sobre ${tema}`}
            className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}
          >
            <X size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
            Cerrar
          </button>
        </span>
      )}
    </span>
  );
}
