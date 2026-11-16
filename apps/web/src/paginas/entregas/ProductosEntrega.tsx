import type { LineaPedidoEntrega } from '@almacenity/tipos';
import { nombreLineaCarrito } from '../../carrito/lineas';

interface PropiedadesProductosEntrega {
  numero: number;
  lineas: LineaPedidoEntrega[];
}

export function ProductosEntrega({ numero, lineas }: PropiedadesProductosEntrega) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-cuerpo-pequeno text-texto-suave">Productos</span>
      <ul aria-label={`Productos del pedido #${numero}`} className="flex flex-col gap-1">
        {lineas.map(function (linea) {
          return (
            <li key={linea.varianteId} className="flex gap-2 text-cuerpo text-texto">
              <span className="w-10 shrink-0 text-right font-semibold tabular-nums">
                {linea.cantidad} ×
              </span>
              <span className="min-w-0 break-words">{nombreLineaCarrito(linea)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
