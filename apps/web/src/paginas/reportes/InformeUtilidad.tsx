import type { FiltroReporteVentas, ReporteUtilidad } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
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
        <p
          role="note"
          className="rounded-md bg-advertencia-suave px-3 py-2 text-cuerpo-pequeno text-advertencia-texto"
        >
          {describirLineasSinCosto(reporte.lineasSinCosto)}
        </p>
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
      <div className="overflow-x-auto">
        <table className="w-full rounded-lg border border-borde bg-superficie text-left text-cuerpo-pequeno">
          <caption className="pb-1 text-left text-cuerpo font-semibold text-texto">
            Utilidad por día
          </caption>
          <thead className="bg-fondo text-texto-suave">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                Día
              </th>
              {COLUMNAS.map(function (columna) {
                return (
                  <th key={columna} scope="col" className="px-3 py-2 text-right font-medium">
                    {columna}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filas.map(function (dia) {
              return (
                <tr key={dia.fecha} className="border-t border-borde">
                  <th scope="row" className="px-3 py-2 font-normal whitespace-nowrap text-texto">
                    <time dateTime={dia.fecha}>{formatearDia(dia.fecha)}</time>
                  </th>
                  {[
                    dia.ventasBrutas,
                    dia.creditosAprobados,
                    dia.ventasNetas,
                    dia.costoVendido,
                    dia.utilidadBruta,
                  ].map(function (valor, indice) {
                    return (
                      <td
                        key={COLUMNAS[indice]}
                        className="px-3 py-2 text-right whitespace-nowrap text-texto tabular-nums"
                      >
                        {formatearPesos(valor)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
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
        <h2 id="titulo-utilidad" className="text-subtitulo font-semibold text-texto">
          Utilidad bruta
        </h2>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Pedidos entregados en el período, por fecha de entrega. Las devoluciones se descuentan en
          la fecha en que se aprobaron y su costo no se recupera.
        </p>
      </div>
      {contenido}
    </section>
  );
}
