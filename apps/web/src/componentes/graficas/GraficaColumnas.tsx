import { useId } from 'react';
import { LeyendaGrafica } from './LeyendaGrafica';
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
  const maximo = maximoAbsoluto(
    datos.map(function (dato) {
      return dato.valor;
    }),
  );
  const mayor = datos.find(function (dato) {
    return Math.abs(dato.valor) === maximo;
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
      <LeyendaGrafica series={[serie]} />
      {mayor && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Día más alto: <span className="font-semibold text-texto">{mayor.etiqueta}</span> ·{' '}
          <span className="font-semibold text-texto tabular-nums">{mayor.texto}</span>
        </p>
      )}
      <div aria-hidden="true" className="flex flex-col gap-1">
        <div
          className={`flex items-end gap-0.5 border-b border-borde ${compacta ? 'h-24' : 'h-40'}`}
        >
          {datos.map(function (dato) {
            return (
              <div
                key={dato.clave}
                title={`${dato.etiqueta}: ${dato.texto}`}
                className="flex h-full min-w-0 flex-1 items-end"
              >
                <div
                  data-serie={serie}
                  className={`w-full rounded-t-sm ${SERIES[serie].fondo} ${CLASE_ANIMACION_COLUMNA}`}
                  style={{ height: `${proporcion(dato.valor, maximo)}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="flex justify-between gap-3 text-cuerpo-pequeno text-texto-suave">
          <span>{datos[0]?.etiqueta}</span>
          {datos.length > 1 && <span>{datos[datos.length - 1].etiqueta}</span>}
        </div>
      </div>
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
