import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesSelectorCantidad {
  valor: number;
  maximo: number;
  etiqueta: string;
  deshabilitado?: boolean;
  alCambiar: (valor: number) => void;
}

export function SelectorCantidad({
  valor,
  maximo,
  etiqueta,
  deshabilitado = false,
  alCambiar,
}: PropiedadesSelectorCantidad) {
  const idCampo = useId();
  const tope = Math.max(1, maximo);

  function fijar(nuevo: number) {
    alCambiar(Math.max(1, Math.min(nuevo, tope)));
  }

  return (
    <div className="flex items-stretch gap-2">
      <label htmlFor={idCampo} className="sr-only">
        {etiqueta}
      </label>
      <button
        type="button"
        aria-label={`Restar uno a ${etiqueta.toLowerCase()}`}
        disabled={deshabilitado || valor <= 1}
        onClick={function () {
          fijar(valor - 1);
        }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border-[1.5px] border-borde-interactivo bg-superficie text-texto hover:bg-primario-suave disabled:cursor-not-allowed disabled:border-borde disabled:text-texto-deshabilitado"
      >
        <Minus size={TAMANO_ICONO.control} aria-hidden="true" />
      </button>
      <input
        id={idCampo}
        inputMode="numeric"
        autoComplete="off"
        disabled={deshabilitado}
        value={valor}
        onChange={function (evento) {
          const limpio = evento.target.value.replace(/\D/g, '');
          if (limpio !== '') {
            fijar(Number(limpio));
          }
        }}
        className="h-12 w-16 rounded-sm border-[1.5px] border-borde-interactivo bg-superficie text-center text-cuerpo tabular-nums disabled:border-borde disabled:bg-borde disabled:text-texto-deshabilitado"
      />
      <button
        type="button"
        aria-label={`Sumar uno a ${etiqueta.toLowerCase()}`}
        disabled={deshabilitado || valor >= tope}
        onClick={function () {
          fijar(valor + 1);
        }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border-[1.5px] border-borde-interactivo bg-superficie text-texto hover:bg-primario-suave disabled:cursor-not-allowed disabled:border-borde disabled:text-texto-deshabilitado"
      >
        <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
      </button>
    </div>
  );
}
