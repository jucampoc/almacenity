import { TriangleAlert } from 'lucide-react';
import { describirPrecio, describirSinStock, type Conflicto } from '../../pedidos/conflictos';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesAvisoConflicto {
  conflicto: Conflicto;
  indicacion: string;
}

export function AvisoConflicto({ conflicto, indicacion }: PropiedadesAvisoConflicto) {
  const titulo =
    conflicto.tipo === 'stock'
      ? 'Algunos productos no tienen stock suficiente'
      : 'El precio de algunos productos cambió';
  const detalle =
    conflicto.tipo === 'stock'
      ? conflicto.lineas.map(describirSinStock)
      : conflicto.lineas.map(describirPrecio);
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto"
    >
      <TriangleAlert size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{titulo}</p>
        <ul className="list-disc pl-5">
          {detalle.map(function (texto) {
            return <li key={texto}>{texto}</li>;
          })}
        </ul>
        <p className="text-cuerpo-pequeno">{indicacion}</p>
      </div>
    </div>
  );
}
