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
    <dl aria-label={etiqueta} className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
      <div>
        <dt className="text-slate-500">Líneas</dt>
        <dd className="font-semibold text-slate-800">{lineas}</dd>
      </div>
      <div>
        <dt className="text-slate-500">Unidades</dt>
        <dd className="font-semibold text-slate-800">{unidades}</dd>
      </div>
      <div>
        <dt className="text-slate-500">{etiquetaValor}</dt>
        <dd className="font-semibold text-slate-800">{formatearPesos(valor)}</dd>
      </div>
    </dl>
  );
}
