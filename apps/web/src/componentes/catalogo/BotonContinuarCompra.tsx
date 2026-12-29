import { ClipboardList } from 'lucide-react';
import { useState } from 'react';
import { Boton } from '../formulario/Boton';
import { emitirTraspasoCompra } from '../../api/compra';
import { useCarrito } from '../../carrito/useCarrito';
import { useCatalogo } from '../../catalogo/contexto';
import { ErroresApi } from '../formulario/ErroresApi';

export function BotonContinuarCompra() {
  const { lineas, total } = useCarrito();
  const { codigoMayorista, compraMinima } = useCatalogo();
  const bajoMinimo = compraMinima !== null && total < compraMinima;
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const disponibles = lineas.filter(function (linea) {
    return !linea.noDisponible;
  });

  async function continuar() {
    asignarEnviando(true);
    asignarError(null);
    try {
      const traspaso = await emitirTraspasoCompra({
        lineas: disponibles.map(function (linea) {
          return { varianteId: linea.varianteId, cantidad: linea.cantidad };
        }),
        ...(codigoMayorista ? { codigoMayorista } : {}),
      });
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
      <Boton
        disabled={enviando || disponibles.length === 0 || bajoMinimo}
        onClick={function () {
          void continuar();
        }}
        variante="principal"
        icono={ClipboardList}
        className="sm:self-start"
      >
        {enviando ? 'Preparando tu compra…' : 'Continuar compra'}
      </Boton>
    </div>
  );
}
