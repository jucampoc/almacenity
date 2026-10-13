import { useState } from 'react';
import { CLASES_BOTON_PELIGRO, CLASES_BOTON_SECUNDARIO } from './estilos';

interface PropiedadesDescarteBorrador {
  mensaje: string;
  textoBoton?: string;
  alDescartar: () => void;
}

export function DescarteBorrador({
  mensaje,
  textoBoton = 'Descartar borrador',
  alDescartar,
}: PropiedadesDescarteBorrador) {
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
        {textoBoton}
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-labelledby="mensaje-descartar"
      className="flex basis-full flex-col gap-3 rounded-lg border border-borde bg-superficie-elevada p-4 shadow-dialogo"
    >
      <p id="mensaje-descartar" className="text-cuerpo text-texto">
        {mensaje}
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={function () {
            asignarConfirmando(false);
            alDescartar();
          }}
          className={CLASES_BOTON_PELIGRO}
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
