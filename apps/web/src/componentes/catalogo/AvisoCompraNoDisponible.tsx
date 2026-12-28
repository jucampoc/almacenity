import { Aviso } from '../Aviso';

export function AvisoCompraNoDisponible() {
  return (
    <Aviso role="status" variante="informacion">
      <div className="flex flex-col gap-1">
        <p className="font-semibold">Ahora no se pueden hacer pedidos en esta tienda</p>
        <p>Inténtalo más tarde. Tu carrito se conserva.</p>
      </div>
    </Aviso>
  );
}
