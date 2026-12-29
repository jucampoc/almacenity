import { ShoppingCart } from 'lucide-react';
import { useCarrito } from '../../carrito/useCarrito';
import { useCatalogo } from '../../catalogo/contexto';
import { EnlaceBoton } from '../formulario/EnlaceBoton';

const MAXIMO_VISIBLE = 99;

export function BotonCarrito() {
  const { base } = useCatalogo();
  const { unidades } = useCarrito();
  const etiqueta =
    unidades === 0
      ? 'Carrito vacío'
      : `Carrito, ${unidades} ${unidades === 1 ? 'unidad' : 'unidades'}`;
  return (
    <EnlaceBoton
      to={`${base}/carrito`}
      aria-label={etiqueta}
      variante="secundario"
      icono={ShoppingCart}
    >
      <span className="hidden sm:inline">Carrito</span>
      {unidades > 0 && (
        <span
          aria-hidden="true"
          className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primario px-1.5 text-etiqueta font-semibold text-on-primario tabular-nums"
        >
          {unidades > MAXIMO_VISIBLE ? `${MAXIMO_VISIBLE}+` : unidades}
        </span>
      )}
    </EnlaceBoton>
  );
}
