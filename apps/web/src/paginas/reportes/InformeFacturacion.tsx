import type { FiltroReporteVentas, ReporteVentas } from '@almacenity/tipos';
import { useState } from 'react';
import { GraficaColumnas } from '../../componentes/graficas/GraficaColumnas';
import { formatearPesos } from '../../utilidades/formato';
import { useReporteVentas } from './consultas';
import { ControlesPaginacion } from './ControlesPaginacion';
import { EstadoConsulta } from './EstadoConsulta';
import { describirCantidadFacturas, formatearDia } from './formato';
import { FILAS_POR_PAGINA, filasDePagina, totalPaginas } from './paginacion';

interface PropiedadesInforme {
  filtro: FiltroReporteVentas;
  habilitado: boolean;
}

function sinFacturas(reporte: ReporteVentas): boolean {
  return reporte.cantidad === 0;
}

function ResumenVentas({ reporte }: { reporte: ReporteVentas }) {
  return (
    <dl
      aria-label="Resumen del período"
      className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2 sm:max-w-xl"
    >
      <div
        data-serie="ventas"
        className="flex min-w-0 flex-col rounded-lg border border-borde border-l-4 border-l-primario bg-superficie px-3 py-2"
      >
        <dt className="text-cuerpo-pequeno text-texto-suave">Total facturado</dt>
        <dd className="text-titulo font-bold break-words text-texto tabular-nums">
          {formatearPesos(reporte.total)}
        </dd>
      </div>
      <div className="flex min-w-0 flex-col rounded-lg border border-borde bg-superficie px-3 py-2">
        <dt className="text-cuerpo-pequeno text-texto-suave">Facturas</dt>
        <dd className="text-titulo font-bold text-texto tabular-nums">{reporte.cantidad}</dd>
      </div>
    </dl>
  );
}

interface PropiedadesTabla {
  reporte: ReporteVentas;
  pagina: number;
  alCambiarPagina: (pagina: number) => void;
}

function TablaSubtotales({ reporte, pagina, alCambiarPagina }: PropiedadesTabla) {
  const paginas = totalPaginas(reporte.dias.length);
  const actual = Math.min(pagina, paginas);
  const filas = filasDePagina(reporte.dias, actual);
  const primera = (actual - 1) * FILAS_POR_PAGINA + 1;
  return (
    <div className="flex flex-col gap-2 sm:max-w-xl">
      <div
        role="region"
        aria-label="Subtotales por día, desplazable"
        tabIndex={0}
        className="overflow-x-auto rounded-lg border border-borde bg-superficie"
      >
        <table className="w-full text-left text-cuerpo-pequeno">
          <caption className="px-3 pt-2 pb-1 text-left text-cuerpo font-semibold text-texto">
            Subtotales por día
          </caption>
          <thead className="bg-fondo text-texto-suave">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                Día
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Facturas
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map(function (dia) {
              return (
                <tr key={dia.fecha} className="border-t border-borde">
                  <th scope="row" className="px-3 py-2 font-normal whitespace-nowrap text-texto">
                    <time dateTime={dia.fecha}>{formatearDia(dia.fecha)}</time>
                  </th>
                  <td className="px-3 py-2 text-right text-texto tabular-nums">{dia.cantidad}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap text-texto tabular-nums">
                    {formatearPesos(dia.total)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-cuerpo-pequeno text-texto-suave">
        {reporte.dias.length === 1
          ? '1 día con facturas'
          : `Días ${primera} a ${primera + filas.length - 1} de ${reporte.dias.length} con facturas`}
      </p>
      {paginas > 1 && (
        <ControlesPaginacion
          etiqueta="Páginas de subtotales por día"
          pagina={actual}
          total={paginas}
          alCambiar={alCambiarPagina}
        />
      )}
    </div>
  );
}

export function InformeFacturacion({ filtro, habilitado }: PropiedadesInforme) {
  const consulta = useReporteVentas(filtro, habilitado);
  const rango = `${filtro.desde}|${filtro.hasta}`;
  const [paginacion, asignarPaginacion] = useState({ rango, pagina: 1 });
  const pagina = paginacion.rango === rango ? paginacion.pagina : 1;

  function cambiarPagina(siguiente: number) {
    asignarPaginacion({ rango, pagina: siguiente });
  }

  return (
    <section aria-labelledby="titulo-facturacion" className="flex flex-col gap-3">
      <div className="flex flex-col">
        <h2 id="titulo-facturacion" className="text-subtitulo font-semibold text-texto">
          Facturación por período
        </h2>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Facturas emitidas, sin anuladas. Fechas en hora de Bogotá.
        </p>
      </div>
      <EstadoConsulta
        consulta={consulta}
        habilitado={habilitado}
        textoCarga="Cargando facturación…"
        textoVacio="No hay facturas en este período"
        estaVacio={sinFacturas}
      >
        {function (reporte) {
          return (
            <>
              <ResumenVentas reporte={reporte} />
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
                <GraficaColumnas
                  compacta
                  titulo="Facturación por día"
                  unidad={`Pesos (COP) facturados cada día · ${describirCantidadFacturas(reporte.cantidad)}`}
                  encabezadoValor="Total facturado"
                  serie="ventas"
                  datos={reporte.dias.map(function (dia) {
                    return {
                      clave: dia.fecha,
                      etiqueta: formatearDia(dia.fecha),
                      valor: dia.total,
                      texto: formatearPesos(dia.total),
                    };
                  })}
                />
                <TablaSubtotales
                  reporte={reporte}
                  pagina={pagina}
                  alCambiarPagina={cambiarPagina}
                />
              </div>
            </>
          );
        }}
      </EstadoConsulta>
    </section>
  );
}
