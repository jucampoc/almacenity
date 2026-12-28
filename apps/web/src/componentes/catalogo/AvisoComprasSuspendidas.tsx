import { Heading } from '@astryxdesign/core/Heading';
import { Aviso } from '../Aviso';
import { useComprasDisponibles } from '../../carrito/useComprasDisponibles';

export function AvisoComprasSuspendidas() {
  const comprasDisponibles = useComprasDisponibles();
  if (comprasDisponibles) {
    return null;
  }
  return (
    <Aviso
      role="status"
      aria-labelledby="titulo-compras-suspendidas"
      variante="advertencia"
      className="mb-4 md:mb-6"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          level={2}
          id="titulo-compras-suspendidas"
          className="text-cuerpo-destacado font-semibold"
        >
          Esta tienda no recibe pedidos por ahora
        </Heading>
        <p className="text-cuerpo">
          Puedes ver el catálogo, pero no hacer pedidos ni crear una cuenta mientras tanto.
        </p>
      </div>
    </Aviso>
  );
}
