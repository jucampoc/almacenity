import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
import { TAMANO_ICONO } from '../../componentes/iconos';

export function AvisoActualizacionCobro({ alReintentar }: { alReintentar: () => void }) {
  return (
    <Aviso role="alert" variante="error">
      <div className="flex flex-col gap-3">
        <p className="flex items-start gap-2 text-cuerpo-pequeno">
          <TriangleAlert
            size={TAMANO_ICONO.etiqueta}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          No se pudo actualizar el cobro de la factura. Actualízalo para ver lo que falta de la
          cuota y continuar con el pago.
        </p>
        <Boton
          onClick={alReintentar}
          variante="secundario"
          icono={RefreshCw}
          className="self-start"
        >
          Actualizar cobro
        </Boton>
      </div>
    </Aviso>
  );
}
