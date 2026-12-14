import { Info } from 'lucide-react';
import { TAMANO_ICONO } from '../iconos';

export function AvisoCompraNoDisponible() {
  return (
    <div
      role="status"
      className="flex gap-2 rounded-md bg-informacion-suave px-4 py-3 text-cuerpo text-informacion-texto"
    >
      <Info size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">Ahora no se pueden hacer pedidos en esta tienda</p>
        <p>Inténtalo más tarde. Tu carrito se conserva.</p>
      </div>
    </div>
  );
}
