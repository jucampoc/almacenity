import { useId, type ReactNode } from 'react';
import { LeyendaGrafica } from './LeyendaGrafica';
import {
  CLASE_ANIMACION_BARRA,
  maximoAbsoluto,
  proporcion,
  SERIES,
  type SerieGrafica,
} from './series';

export interface DatoBarra {
  clave: string;
  etiqueta: string;
  detalle?: string;
  valor: number;
  texto: string;
  serie: SerieGrafica;
}

interface PropiedadesGraficaBarras {
  titulo: string;
  unidad: string;
  datos: DatoBarra[];
  pie?: ReactNode;
}

export function GraficaBarras({ titulo, unidad, datos, pie }: PropiedadesGraficaBarras) {
  const idTitulo = useId();
  const maximo = maximoAbsoluto(
    datos.map(function (dato) {
      return dato.valor;
    }),
  );
  const series = [
    ...new Set(
      datos.map(function (dato) {
        return dato.serie;
      }),
    ),
  ];
  return (
    <figure
      aria-labelledby={idTitulo}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <figcaption className="flex flex-col">
        <span id={idTitulo} className="text-cuerpo-destacado font-semibold text-texto">
          {titulo}
        </span>
        <span className="text-cuerpo-pequeno text-texto-suave">{unidad}</span>
      </figcaption>
      <LeyendaGrafica series={series} />
      <ul aria-label={titulo} className="flex flex-col gap-3">
        {datos.map(function (dato) {
          return (
            <li
              key={dato.clave}
              aria-label={`${dato.etiqueta}${dato.detalle ? `, ${dato.detalle}` : ''}: ${dato.texto}`}
              className="flex flex-col gap-1"
            >
              <div className="flex items-baseline justify-between gap-3 text-cuerpo-pequeno">
                <span className="min-w-0 break-words text-texto">
                  {dato.etiqueta}
                  {dato.detalle && <span className="text-texto-suave"> · {dato.detalle}</span>}
                </span>
                <span className="shrink-0 font-semibold text-texto tabular-nums">{dato.texto}</span>
              </div>
              <div aria-hidden="true" className="h-3 w-full overflow-hidden rounded-sm bg-fondo">
                <div
                  data-serie={dato.serie}
                  className={`h-full rounded-sm ${SERIES[dato.serie].fondo} ${CLASE_ANIMACION_BARRA}`}
                  style={{ width: `${proporcion(dato.valor, maximo)}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {pie}
    </figure>
  );
}
