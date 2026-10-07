import { CLASES_BOTON_SECUNDARIO } from './estilos';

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
      className="flex flex-col gap-3 rounded-lg bg-amber-50 p-4"
    >
      <p id="mensaje-desactivacion" className="text-sm text-amber-900">
        {mensaje}
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={alConfirmar}
          disabled={deshabilitado}
          className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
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
