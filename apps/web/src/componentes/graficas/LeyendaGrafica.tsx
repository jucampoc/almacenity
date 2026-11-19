import { SERIES, type SerieGrafica } from './series';

export function LeyendaGrafica({ series }: { series: SerieGrafica[] }) {
  return (
    <ul aria-label="Leyenda" className="flex flex-wrap gap-x-4 gap-y-1 text-cuerpo-pequeno">
      {series.map(function (serie) {
        return (
          <li key={serie} className="flex items-center gap-2 text-texto-suave">
            <span
              aria-hidden="true"
              className={`inline-block size-3 rounded-sm ${SERIES[serie].fondo}`}
            />
            {SERIES[serie].nombre}
          </li>
        );
      })}
    </ul>
  );
}
