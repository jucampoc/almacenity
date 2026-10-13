import { useId } from 'react';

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
    <div className="flex items-center gap-1">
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
        className="h-10 w-10 rounded-lg border border-slate-300 bg-white text-lg font-semibold text-slate-700 disabled:opacity-40"
      >
        −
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
        className="h-10 w-14 rounded-lg border border-slate-300 bg-white text-center text-base disabled:bg-slate-100"
      />
      <button
        type="button"
        aria-label={`Sumar uno a ${etiqueta.toLowerCase()}`}
        disabled={deshabilitado || valor >= tope}
        onClick={function () {
          fijar(valor + 1);
        }}
        className="h-10 w-10 rounded-lg border border-slate-300 bg-white text-lg font-semibold text-slate-700 disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
}
