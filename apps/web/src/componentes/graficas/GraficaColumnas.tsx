import { useId } from 'react';
import { LeyendaGrafica } from './LeyendaGrafica';
import { PanelDetalle } from './PanelDetalle';
import { CLASE_TRANSICION_SELECCION, useSeleccionGrafica, type DetalleDato } from './seleccion';
import {
  CLASE_ANIMACION_COLUMNA,
  maximoAbsoluto,
  proporcion,
  SERIES,
  type SerieGrafica,
} from './series';

export interface DatoColumna {
  clave: string;
  etiqueta: string;
  valor: number;
  texto: string;
  serie?: SerieGrafica;
  detalles?: DetalleDato[];
}

interface PropiedadesGraficaColumnas {
  titulo: string;
  unidad: string;
  encabezadoValor: string;
  serie: SerieGrafica;
  datos: DatoColumna[];
  compacta?: boolean;
}

export function GraficaColumnas({
  titulo,
  unidad,
  encabezadoValor,
  serie,
  datos,
  compacta = false,
}: PropiedadesGraficaColumnas) {
  const idTitulo = useId();
  const idDetalle = useId();
  const seleccion = useSeleccionGrafica(
    datos.map(function (dato) {
      return dato.clave;
    }),
  );
  const maximo = maximoAbsoluto(
    datos.map(function (dato) {
      return dato.valor;
    }),
  );
  const mayor = datos.find(function (dato) {
    return Math.abs(dato.valor) === maximo;
  });
  const series = [
    ...new Set(
      datos.map(function (dato) {
        return dato.serie ?? serie;
      }),
    ),
  ];
  const activo = datos.find(function (dato) {
    return dato.clave === seleccion.activa;
  });
  return (
    <figure
      aria-labelledby={idTitulo}
      className={`relative flex min-w-0 flex-col rounded-lg border border-borde bg-superficie ${
        compacta ? 'gap-2 p-3' : 'gap-3 p-4'
      }`}
    >
      <figcaption className="flex flex-col">
        <span id={idTitulo} className="text-cuerpo-destacado font-semibold text-texto">
          {titulo}
        </span>
        <span className="text-cuerpo-pequeno text-texto-suave">{unidad}</span>
      </figcaption>
      <LeyendaGrafica series={series} />
      {mayor && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Día más alto: <span className="font-semibold text-texto">{mayor.etiqueta}</span> ·{' '}
          <span className="font-semibold text-texto tabular-nums">{mayor.texto}</span>
        </p>
      )}
      <div className="flex flex-col gap-1">
        <div
          role="group"
          aria-label={`${titulo}: elige un día para ver su detalle`}
          onMouseLeave={seleccion.salir}
          className={`flex items-end gap-0.5 border-b border-borde ${compacta ? 'h-24' : 'h-40'}`}
        >
          {datos.map(function (dato, indice) {
            const serieDato = dato.serie ?? serie;
            const activa = seleccion.activa === dato.clave;
            return (
              <button
                key={dato.clave}
                {...seleccion.propiedadesBoton(dato.clave, indice)}
                aria-label={`${dato.etiqueta}: ${dato.texto}`}
                aria-controls={idDetalle}
                title={`${dato.etiqueta}: ${dato.texto}`}
                className="flex h-full min-w-0 flex-1 cursor-pointer items-end rounded-t-sm"
              >
                <span
                  data-serie={serieDato}
                  className={`block w-full rounded-t-sm ${SERIES[serieDato].fondo} ${CLASE_ANIMACION_COLUMNA} ${CLASE_TRANSICION_SELECCION} ${
                    seleccion.activa !== null && !activa ? 'opacity-40' : 'opacity-100'
                  } ${activa ? 'outline-2 outline-offset-1 outline-texto' : ''}`}
                  style={{ height: `${proporcion(dato.valor, maximo)}%` }}
                />
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="flex justify-between gap-3 text-cuerpo-pequeno text-texto-suave"
        >
          <span>{datos[0]?.etiqueta}</span>
          {datos.length > 1 && <span>{datos[datos.length - 1].etiqueta}</span>}
        </div>
      </div>
      <PanelDetalle
        id={idDetalle}
        titulo={titulo}
        clave={activo ? activo.clave : null}
        encabezado={activo?.etiqueta}
        detalles={activo?.detalles}
        fijado={activo !== undefined && seleccion.fijada === activo.clave}
        indicacion="Pasa el cursor, toca o enfoca un día para ver su detalle. Toca o pulsa Enter para dejarlo fijo."
        alCerrar={seleccion.cerrar}
      />
      <div className="sr-only">
        <table>
          <caption>{titulo}</caption>
          <thead>
            <tr>
              <th scope="col">Día</th>
              <th scope="col">{encabezadoValor}</th>
            </tr>
          </thead>
          <tbody>
            {datos.map(function (dato) {
              return (
                <tr key={dato.clave}>
                  <th scope="row">{dato.etiqueta}</th>
                  <td>{dato.texto}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
