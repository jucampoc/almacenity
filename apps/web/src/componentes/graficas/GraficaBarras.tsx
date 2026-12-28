import { useId, type ReactNode } from 'react';
import { LeyendaGrafica } from './LeyendaGrafica';
import { PanelDetalle } from './PanelDetalle';
import { CLASE_TRANSICION_SELECCION, useSeleccionGrafica, type DetalleDato } from './seleccion';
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
  detalles?: DetalleDato[];
}

interface PropiedadesGraficaBarras {
  titulo: string;
  unidad: string;
  datos: DatoBarra[];
  pie?: ReactNode;
}

export function GraficaBarras({ titulo, unidad, datos, pie }: PropiedadesGraficaBarras) {
  const idTitulo = useId();
  const idDetalle = useId();
  const interactiva = datos.some(function (dato) {
    return dato.detalles !== undefined;
  });
  const seleccion = useSeleccionGrafica(
    datos.map(function (dato) {
      return dato.clave;
    }),
  );
  const activo = datos.find(function (dato) {
    return dato.clave === seleccion.activa;
  });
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
      <ul
        aria-label={titulo}
        onMouseLeave={interactiva ? seleccion.salir : undefined}
        className={`flex flex-col ${interactiva ? 'gap-1' : 'gap-3'}`}
      >
        {datos.map(function (dato, indice) {
          const activa = interactiva && seleccion.activa === dato.clave;
          const contenido = (
            <>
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
                  className={`h-full rounded-sm ${SERIES[dato.serie].fondo} ${CLASE_ANIMACION_BARRA} ${CLASE_TRANSICION_SELECCION} ${
                    interactiva && seleccion.activa !== null && !activa
                      ? 'opacity-40'
                      : 'opacity-100'
                  }`}
                  style={{ width: `${proporcion(dato.valor, maximo)}%` }}
                />
              </div>
            </>
          );
          return (
            <li
              key={dato.clave}
              aria-label={`${dato.etiqueta}${dato.detalle ? `, ${dato.detalle}` : ''}: ${dato.texto}`}
              className="flex flex-col gap-1"
            >
              {interactiva ? (
                <button
                  {...seleccion.propiedadesBoton(dato.clave, indice)}
                  aria-controls={idDetalle}
                  className={`flex min-h-control w-full cursor-pointer flex-col justify-center gap-1 rounded-md px-2 py-1 text-left ${CLASE_TRANSICION_SELECCION} ${
                    activa ? 'bg-primario-suave' : 'hover:bg-fondo'
                  }`}
                >
                  {contenido}
                </button>
              ) : (
                contenido
              )}
            </li>
          );
        })}
      </ul>
      {interactiva && (
        <PanelDetalle
          id={idDetalle}
          titulo={titulo}
          clave={activo ? activo.clave : null}
          encabezado={activo?.etiqueta}
          detalles={activo?.detalles}
          fijado={activo !== undefined && seleccion.fijada === activo.clave}
          indicacion="Pasa el cursor, toca o enfoca una barra para ver su detalle. Toca o pulsa Enter para dejarlo fijo."
          alCerrar={seleccion.cerrar}
        />
      )}
      {pie}
    </figure>
  );
}
