import { calcularPrecioFinal, tieneDescuento } from '@almacenity/tipos';
import { formatearPesos } from '../../utilidades/formato';
import { formatearPorcentaje } from '../../utilidades/porcentajes';

interface PropiedadesVistaPreviaDescuento {
  precioNormal: number | null;
  porcentaje: number | null;
  titulo?: string;
}

export function VistaPreviaDescuento({
  precioNormal,
  porcentaje,
  titulo = 'Vista previa del precio',
}: PropiedadesVistaPreviaDescuento) {
  const conDescuento = tieneDescuento(porcentaje);
  return (
    <section
      aria-label={titulo}
      className="flex flex-col gap-2 rounded-md border border-borde bg-fondo p-3 text-cuerpo-pequeno"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-texto-suave">Precio normal</dt>
        <dd className="text-right text-texto tabular-nums">
          {precioNormal === null ? 'Sin precio' : formatearPesos(precioNormal)}
        </dd>
        <dt className="text-texto-suave">Descuento</dt>
        <dd className="text-right text-texto tabular-nums">
          {conDescuento ? formatearPorcentaje(porcentaje) : 'Sin descuento'}
        </dd>
        <dt className="font-semibold text-texto">Precio final</dt>
        <dd className="text-right text-cuerpo-destacado font-bold text-texto tabular-nums">
          {precioNormal === null
            ? 'Sin precio'
            : formatearPesos(calcularPrecioFinal(precioNormal, porcentaje))}
        </dd>
      </dl>
    </section>
  );
}
