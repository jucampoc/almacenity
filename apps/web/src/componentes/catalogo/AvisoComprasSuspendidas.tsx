import { TriangleAlert } from 'lucide-react';
import { useComprasDisponibles } from '../../carrito/useComprasDisponibles';
import { TAMANO_ICONO } from '../iconos';

export function AvisoComprasSuspendidas() {
  const comprasDisponibles = useComprasDisponibles();
  if (comprasDisponibles) {
    return null;
  }
  return (
    <section
      role="status"
      aria-labelledby="titulo-compras-suspendidas"
      className="mb-4 flex items-start gap-3 rounded-lg bg-advertencia-suave p-4 text-advertencia-texto md:mb-6"
    >
      <TriangleAlert size={TAMANO_ICONO.nav} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="titulo-compras-suspendidas" className="text-cuerpo-destacado font-semibold">
          Esta tienda no recibe pedidos por ahora
        </h2>
        <p className="text-cuerpo">
          Puedes ver el catálogo, pero no hacer pedidos ni crear una cuenta mientras tanto.
        </p>
      </div>
    </section>
  );
}
