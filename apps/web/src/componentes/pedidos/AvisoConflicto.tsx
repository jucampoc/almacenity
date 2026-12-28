import { Aviso } from '../Aviso';
import { describirPrecio, describirSinStock, type Conflicto } from '../../pedidos/conflictos';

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
    <Aviso role="alert" variante="advertencia">
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{titulo}</p>
        <ul className="list-disc pl-5">
          {detalle.map(function (texto) {
            return <li key={texto}>{texto}</li>;
          })}
        </ul>
        <p className="text-cuerpo-pequeno">{indicacion}</p>
      </div>
    </Aviso>
  );
}
