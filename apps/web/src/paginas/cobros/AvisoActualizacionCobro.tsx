import { RefreshCw, TriangleAlert } from 'lucide-react';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';

export function AvisoActualizacionCobro({ alReintentar }: { alReintentar: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-md border border-error bg-error-suave p-3 text-error-texto"
    >
      <p className="flex items-start gap-2 text-cuerpo-pequeno">
        <TriangleAlert
          size={TAMANO_ICONO.etiqueta}
          className="mt-0.5 shrink-0"
          aria-hidden="true"
        />
        No se pudo actualizar el cobro de la factura. Actualízalo para ver lo que falta de la cuota
        y continuar con el pago.
      </p>
      <button
        type="button"
        onClick={alReintentar}
        className={`${CLASES_BOTON_SECUNDARIO} self-start`}
      >
        <RefreshCw size={TAMANO_ICONO.control} aria-hidden="true" />
        Actualizar cobro
      </button>
    </div>
  );
}
