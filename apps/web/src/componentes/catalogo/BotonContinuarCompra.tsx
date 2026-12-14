import { ClipboardList } from 'lucide-react';
import { useState } from 'react';
import { emitirTraspasoCompra } from '../../api/compra';
import { useCarrito } from '../../carrito/useCarrito';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

export function BotonContinuarCompra() {
  const { lineas } = useCarrito();
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const disponibles = lineas.filter(function (linea) {
    return !linea.noDisponible;
  });

  async function continuar() {
    asignarEnviando(true);
    asignarError(null);
    try {
      const traspaso = await emitirTraspasoCompra(
        disponibles.map(function (linea) {
          return { varianteId: linea.varianteId, cantidad: linea.cantidad };
        }),
      );
      window.location.assign(traspaso.url);
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-cuerpo-pequeno text-texto-suave">
        Para hacer el pedido, entra con tu cuenta de cliente de esta tienda o crea una. Tu carrito
        se conserva.
      </p>
      <ErroresApi error={error} />
      <button
        type="button"
        disabled={enviando || disponibles.length === 0}
        onClick={function () {
          void continuar();
        }}
        className={`${CLASES_BOTON_PRINCIPAL} sm:self-start`}
      >
        <ClipboardList size={TAMANO_ICONO.control} aria-hidden="true" />
        {enviando ? 'Preparando tu compra…' : 'Continuar compra'}
      </button>
    </div>
  );
}
