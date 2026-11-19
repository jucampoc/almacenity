import { EtiquetaConAyuda } from '../../componentes/EtiquetaConAyuda';
import { SERIES, type SerieGrafica } from '../../componentes/graficas/series';
import type { Explicacion } from './explicaciones';

interface PropiedadesTarjetaMetrica {
  etiqueta: string;
  valor: string;
  detalle: string;
  serie: SerieGrafica;
  explicacion?: Explicacion;
}

export function TarjetaMetrica({
  etiqueta,
  valor,
  detalle,
  serie,
  explicacion,
}: PropiedadesTarjetaMetrica) {
  return (
    <dl
      data-serie={serie}
      className={`flex flex-col gap-1 rounded-lg border border-borde border-l-4 bg-superficie p-4 ${SERIES[serie].borde}`}
    >
      <dt className="text-cuerpo-pequeno text-texto-suave">
        {explicacion ? (
          <EtiquetaConAyuda
            etiqueta={etiqueta}
            tema={explicacion.tema}
            explicacion={explicacion.texto}
          />
        ) : (
          etiqueta
        )}
      </dt>
      <dd className="text-titulo font-bold break-words text-texto tabular-nums">{valor}</dd>
      <dd className="text-cuerpo-pequeno text-texto-suave">{detalle}</dd>
    </dl>
  );
}
