import { formatearPesos } from '../../utilidades/formato';

interface PropiedadesResumenLineas {
  etiqueta: string;
  lineas: number;
  unidades: number;
  etiquetaValor: string;
  valor: number;
}

export function ResumenLineas({
  etiqueta,
  lineas,
  unidades,
  etiquetaValor,
  valor,
}: PropiedadesResumenLineas) {
  return (
    <dl
      aria-label={etiqueta}
      className="grid grid-cols-3 gap-3 rounded-md bg-fondo p-3 text-cuerpo-pequeno"
    >
      <div>
        <dt className="text-texto-suave">Líneas</dt>
        <dd className="font-semibold text-texto">{lineas}</dd>
      </div>
      <div>
        <dt className="text-texto-suave">Unidades</dt>
        <dd className="font-semibold text-texto">{unidades}</dd>
      </div>
      <div>
        <dt className="text-texto-suave">{etiquetaValor}</dt>
        <dd className="font-semibold text-texto">{formatearPesos(valor)}</dd>
      </div>
    </dl>
  );
}
