import { useState } from 'react';
import { Boton } from './Boton';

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
      <Boton
        onClick={function () {
          asignarConfirmando(true);
        }}
        variante="secundario"
      >
        {textoBoton}
      </Boton>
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
        <Boton
          onClick={function () {
            asignarConfirmando(false);
            alDescartar();
          }}
          variante="peligro"
        >
          Confirmar descarte
        </Boton>
        <Boton
          onClick={function () {
            asignarConfirmando(false);
          }}
          variante="secundario"
        >
          Cancelar
        </Boton>
      </div>
    </div>
  );
}
