import { Boton } from './Boton';

interface PropiedadesConfirmacionDesactivacion {
  mensaje: string;
  deshabilitado: boolean;
  alConfirmar: () => void;
  alCancelar: () => void;
}

export function ConfirmacionDesactivacion({
  mensaje,
  deshabilitado,
  alConfirmar,
  alCancelar,
}: PropiedadesConfirmacionDesactivacion) {
  return (
    <div
      role="alertdialog"
      aria-labelledby="mensaje-desactivacion"
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie-elevada p-4 shadow-dialogo"
    >
      <p id="mensaje-desactivacion" className="text-cuerpo text-texto">
        {mensaje}
      </p>
      <div className="flex gap-3">
        <Boton onClick={alConfirmar} disabled={deshabilitado} variante="principal">
          Confirmar desactivación
        </Boton>
        <Boton onClick={alCancelar} variante="secundario">
          Cancelar
        </Boton>
      </div>
    </div>
  );
}
