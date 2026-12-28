import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { Boton } from '../formulario/Boton';
import { CLASES_CONTROL } from '../formulario/estilos';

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
      <Boton
        icono={Minus}
        aria-label={`Restar uno a ${etiqueta.toLowerCase()}`}
        disabled={deshabilitado || valor <= 1}
        onClick={function () {
          fijar(valor - 1);
        }}
      />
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
        className={`${CLASES_CONTROL} w-16 text-center tabular-nums`}
      />
      <Boton
        icono={Plus}
        aria-label={`Sumar uno a ${etiqueta.toLowerCase()}`}
        disabled={deshabilitado || valor >= tope}
        onClick={function () {
          fijar(valor + 1);
        }}
      />
    </div>
  );
}
