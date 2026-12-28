import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from '@astryxdesign/core/Table';
import { Heading } from '@astryxdesign/core/Heading';
import type { FiltroReporteVentas, ReporteVentas } from '@almacenity/tipos';
import { EtiquetaConAyuda } from '../../componentes/EtiquetaConAyuda';
import { GraficaColumnas } from '../../componentes/graficas/GraficaColumnas';
import { formatearPesos } from '../../utilidades/formato';
import { useReporteVentas } from './consultas';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { claveDeRango, columnasFacturacion } from './detalles';
import { EstadoConsulta } from './EstadoConsulta';
import { EXPLICACION_FACTURACION } from './explicaciones';
import { describirCantidadFacturas, formatearDia } from './formato';
import { describirDiasVisibles, filasDePagina, totalPaginas } from './paginacion';
import { usePaginaDelRango } from './usePaginaDelRango';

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
        <dt className="text-cuerpo-pequeno text-texto-suave">
          <EtiquetaConAyuda
            etiqueta="Total facturado"
            tema={EXPLICACION_FACTURACION.tema}
            explicacion={EXPLICACION_FACTURACION.texto}
          />
        </dt>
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
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        role="region"
        aria-label="Subtotales por día, desplazable"
        tabIndex={0}
        className="overflow-x-auto rounded-lg border border-borde bg-superficie"
      >
        <Table hasHover>
          <caption className="px-3 pt-2 pb-1 text-left text-cuerpo font-semibold text-texto">
            Subtotales por día
          </caption>
          <TableHeader>
            <TableRow isHeaderRow>
              <TableHeaderCell scope="col">Día</TableHeaderCell>
              <TableHeaderCell scope="col" className="text-right">
                Facturas
              </TableHeaderCell>
              <TableHeaderCell scope="col" className="text-right">
                Total
              </TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map(function (dia) {
              return (
                <TableRow key={dia.fecha}>
                  <TableHeaderCell scope="row" className="font-normal whitespace-nowrap text-texto">
                    <time dateTime={dia.fecha}>{formatearDia(dia.fecha)}</time>
                  </TableHeaderCell>
                  <TableCell className="text-right text-texto tabular-nums">
                    {dia.cantidad}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap text-texto tabular-nums">
                    {formatearPesos(dia.total)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-cuerpo-pequeno text-texto-suave">
          {`${describirDiasVisibles(actual, filas.length, reporte.dias.length)} con facturas`}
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
    </div>
  );
}

export function InformeFacturacion({ filtro, habilitado }: PropiedadesInforme) {
  const consulta = useReporteVentas(filtro, habilitado);
  const [pagina, cambiarPagina] = usePaginaDelRango(filtro);

  return (
    <section aria-labelledby="titulo-facturacion" className="flex flex-col gap-3">
      <div className="flex flex-col">
        <Heading level={2} id="titulo-facturacion" className="text-subtitulo font-semibold">
          Facturación por período
        </Heading>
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
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
              <div className="flex min-w-0 flex-col gap-3">
                <ResumenVentas reporte={reporte} />
                <GraficaColumnas
                  key={claveDeRango(filtro)}
                  compacta
                  titulo="Facturación por día"
                  unidad={`Pesos (COP) facturados cada día · ${describirCantidadFacturas(reporte.cantidad)}`}
                  encabezadoValor="Total facturado"
                  serie="ventas"
                  datos={columnasFacturacion(reporte.dias)}
                />
              </div>
              <TablaSubtotales reporte={reporte} pagina={pagina} alCambiarPagina={cambiarPagina} />
            </div>
          );
        }}
      </EstadoConsulta>
    </section>
  );
}
