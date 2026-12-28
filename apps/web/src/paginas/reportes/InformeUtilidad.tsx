import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from '@astryxdesign/core/Table';
import { Heading } from '@astryxdesign/core/Heading';
import type { FiltroReporteVentas, ReporteUtilidad } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { Aviso } from '../../componentes/Aviso';
import { clavesReportes, obtenerReporteUtilidad } from '../../api/reportes';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearPesos } from '../../utilidades/formato';
import { GraficaColumnas } from '../../componentes/graficas/GraficaColumnas';
import { EtiquetaConAyuda } from '../../componentes/EtiquetaConAyuda';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { claveDeRango, columnasUtilidad } from './detalles';
import { EXPLICACION_MARGEN, EXPLICACION_UTILIDAD_BRUTA, type Explicacion } from './explicaciones';
import { describirLineasSinCosto, formatearDia, formatearMargen } from './formato';
import { describirDiasVisibles, filasDePagina, totalPaginas } from './paginacion';
import { usePaginaDelRango } from './usePaginaDelRango';

interface PropiedadesInforme {
  filtro: FiltroReporteVentas;
  habilitado: boolean;
}

const COLUMNAS = ['Ventas brutas', 'Devoluciones', 'Ventas netas', 'Costo vendido', 'Utilidad'];

interface PropiedadesCifra {
  etiqueta: string;
  valor: string;
  explicacion?: Explicacion;
}

function Cifra({ etiqueta, valor, explicacion }: PropiedadesCifra) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-borde bg-superficie px-3 py-2">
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
      <dd className="text-precio font-bold break-words text-texto tabular-nums">{valor}</dd>
    </div>
  );
}

interface PropiedadesResumenUtilidad {
  reporte: ReporteUtilidad;
  rango: string;
  pagina: number;
  alCambiarPagina: (pagina: number) => void;
}

function ResumenUtilidad({ reporte, rango, pagina, alCambiarPagina }: PropiedadesResumenUtilidad) {
  const paginas = totalPaginas(reporte.dias.length);
  const actual = Math.min(pagina, paginas);
  const filas = filasDePagina(reporte.dias, actual);
  return (
    <>
      {reporte.lineasSinCosto > 0 && (
        <Aviso role="note" variante="advertencia">
          {describirLineasSinCosto(reporte.lineasSinCosto)}
        </Aviso>
      )}
      <dl aria-label="Resumen de utilidad" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Cifra etiqueta="Ventas brutas" valor={formatearPesos(reporte.ventasBrutas)} />
        <Cifra etiqueta="Devoluciones" valor={formatearPesos(reporte.creditosAprobados)} />
        <Cifra etiqueta="Ventas netas" valor={formatearPesos(reporte.ventasNetas)} />
        <Cifra etiqueta="Costo vendido" valor={formatearPesos(reporte.costoVendido)} />
        <Cifra
          etiqueta="Utilidad bruta"
          valor={formatearPesos(reporte.utilidadBruta)}
          explicacion={EXPLICACION_UTILIDAD_BRUTA}
        />
        <Cifra
          etiqueta="Margen"
          valor={formatearMargen(reporte.margen)}
          explicacion={EXPLICACION_MARGEN}
        />
      </dl>
      <GraficaColumnas
        key={rango}
        compacta
        titulo="Utilidad bruta por día"
        unidad="Pesos (COP) por día de entrega o devolución; las barras rojas son pérdidas y su altura es el valor absoluto"
        encabezadoValor="Utilidad bruta"
        serie="utilidad"
        datos={columnasUtilidad(reporte.dias)}
      />
      <div className="overflow-x-auto rounded-lg border border-borde bg-superficie">
        <Table hasHover>
          <caption className="pb-1 text-left text-cuerpo font-semibold text-texto">
            Utilidad por día
          </caption>
          <TableHeader>
            <TableRow isHeaderRow>
              <TableHeaderCell scope="col">Día</TableHeaderCell>
              {COLUMNAS.map(function (columna) {
                return (
                  <TableHeaderCell key={columna} scope="col" className="text-right">
                    {columna}
                  </TableHeaderCell>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map(function (dia) {
              return (
                <TableRow key={dia.fecha}>
                  <TableHeaderCell scope="row" className="font-normal whitespace-nowrap text-texto">
                    <time dateTime={dia.fecha}>{formatearDia(dia.fecha)}</time>
                  </TableHeaderCell>
                  {[
                    dia.ventasBrutas,
                    dia.creditosAprobados,
                    dia.ventasNetas,
                    dia.costoVendido,
                    dia.utilidadBruta,
                  ].map(function (valor, indice) {
                    return (
                      <TableCell
                        key={COLUMNAS[indice]}
                        className="text-right whitespace-nowrap text-texto tabular-nums"
                      >
                        {formatearPesos(valor)}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-cuerpo-pequeno text-texto-suave">
          {`${describirDiasVisibles(actual, filas.length, reporte.dias.length)} con entregas o devoluciones`}
        </p>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de utilidad por día"
            pagina={actual}
            total={paginas}
            alCambiar={alCambiarPagina}
          />
        )}
      </div>
    </>
  );
}

export function InformeUtilidad({ filtro, habilitado }: PropiedadesInforme) {
  const [pagina, cambiarPagina] = usePaginaDelRango(filtro);
  const consulta = useQuery({
    queryKey: clavesReportes.reporteUtilidad(filtro),
    queryFn: function () {
      return obtenerReporteUtilidad(filtro);
    },
    enabled: habilitado,
  });

  let contenido;
  if (!habilitado) {
    contenido = null;
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando utilidad…
      </p>
    );
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (consulta.data.dias.length === 0) {
    contenido = <EstadoVacio mensaje="No hay entregas ni devoluciones en este período" />;
  } else {
    contenido = (
      <ResumenUtilidad
        reporte={consulta.data}
        rango={claveDeRango(filtro)}
        pagina={pagina}
        alCambiarPagina={cambiarPagina}
      />
    );
  }

  return (
    <section aria-labelledby="titulo-utilidad" className="flex flex-col gap-3">
      <div className="flex flex-col">
        <Heading level={2} id="titulo-utilidad" className="text-subtitulo font-semibold">
          Utilidad bruta
        </Heading>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Pedidos entregados en el período, por fecha de entrega. Las devoluciones se descuentan en
          la fecha en que se aprobaron y su costo no se recupera.
        </p>
      </div>
      {contenido}
    </section>
  );
}
