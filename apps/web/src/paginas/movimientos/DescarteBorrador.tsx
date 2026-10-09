import { useState } from 'react';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';

interface PropiedadesDescarteBorrador {
  mensaje: string;
  alDescartar: () => void;
}

export function DescarteBorrador({ mensaje, alDescartar }: PropiedadesDescarteBorrador) {
  const [confirmando, asignarConfirmando] = useState(false);

  if (!confirmando) {
    return (
      <button
        type="button"
        onClick={function () {
          asignarConfirmando(true);
        }}
        className={CLASES_BOTON_SECUNDARIO}
      >
        Descartar borrador
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-labelledby="mensaje-descartar"
      className="flex basis-full flex-col gap-3 rounded-lg bg-amber-50 p-4"
    >
      <p id="mensaje-descartar" className="text-sm text-amber-900">
        {mensaje}
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={function () {
            asignarConfirmando(false);
            alDescartar();
          }}
          className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Confirmar descarte
        </button>
        <button
          type="button"
          onClick={function () {
            asignarConfirmando(false);
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
