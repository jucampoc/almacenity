import { tieneDescuento } from '@almacenity/tipos';
import { formatearPesos } from '../../utilidades/formato';
import { formatearPorcentaje } from '../../utilidades/porcentajes';
import { Etiqueta } from '../Etiqueta';

interface PropiedadesPrecioConDescuento {
  precio: number;
  precioNormal: number;
  descuentoPorcentaje: number | null;
  tamano?: 'tarjeta' | 'detalle';
}

const CLASES_PRECIO = {
  tarjeta: 'text-cuerpo-destacado font-bold text-texto',
  detalle: 'text-titulo-grande font-bold text-texto',
};

export function PrecioConDescuento({
  precio,
  precioNormal,
  descuentoPorcentaje,
  tamano = 'tarjeta',
}: PropiedadesPrecioConDescuento) {
  if (!tieneDescuento(descuentoPorcentaje)) {
    return <span className={CLASES_PRECIO[tamano]}>{formatearPesos(precio)}</span>;
  }
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={CLASES_PRECIO[tamano]}>{formatearPesos(precio)}</span>
      <span className="text-cuerpo-pequeno text-texto-suave">
        <span className="sr-only">Antes </span>
        <s>{formatearPesos(precioNormal)}</s>
      </span>
      <Etiqueta variante="exito">
        <span className="sr-only">Descuento de </span>-{formatearPorcentaje(descuentoPorcentaje)}
      </Etiqueta>
    </span>
  );
}
