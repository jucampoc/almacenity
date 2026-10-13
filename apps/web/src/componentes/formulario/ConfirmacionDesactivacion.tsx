import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_SECUNDARIO } from './estilos';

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
        <button
          type="button"
          onClick={alConfirmar}
          disabled={deshabilitado}
          className={CLASES_BOTON_PRINCIPAL}
        >
          Confirmar desactivación
        </button>
        <button type="button" onClick={alCancelar} className={CLASES_BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
