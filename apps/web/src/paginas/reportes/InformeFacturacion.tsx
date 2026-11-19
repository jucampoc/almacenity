import type { FiltroReporteVentas, ReporteVentas } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { clavesReportes, obtenerReporteVentas } from '../../api/reportes';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearPesos } from '../../utilidades/formato';
import { formatearDia } from './formato';

interface PropiedadesInforme {
  filtro: FiltroReporteVentas;
  habilitado: boolean;
}

function ResumenVentas({ reporte }: { reporte: ReporteVentas }) {
  return (
    <>
      <dl
        aria-label="Resumen del período"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:max-w-xl"
      >
        <div className="flex flex-col gap-1 rounded-lg border border-borde bg-superficie p-4">
          <dt className="text-cuerpo-pequeno text-texto-suave">Facturas</dt>
          <dd className="text-precio font-bold text-texto tabular-nums">{reporte.cantidad}</dd>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-borde bg-superficie p-4">
          <dt className="text-cuerpo-pequeno text-texto-suave">Total facturado</dt>
          <dd className="text-precio font-bold text-texto tabular-nums">
            {formatearPesos(reporte.total)}
          </dd>
        </div>
      </dl>
      <table className="w-full overflow-hidden rounded-lg border border-borde bg-superficie text-left text-cuerpo-pequeno sm:max-w-xl">
        <caption className="pb-2 text-left text-cuerpo-destacado font-semibold text-texto">
          Subtotales por día
        </caption>
        <thead className="bg-fondo text-texto-suave">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              Día
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              Facturas
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {reporte.dias.map(function (dia) {
            return (
              <tr key={dia.fecha} className="border-t border-borde">
                <th scope="row" className="px-4 py-3 font-normal text-texto">
                  <time dateTime={dia.fecha}>{formatearDia(dia.fecha)}</time>
                </th>
                <td className="px-4 py-3 text-right text-texto tabular-nums">{dia.cantidad}</td>
                <td className="px-4 py-3 text-right text-texto tabular-nums">
                  {formatearPesos(dia.total)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

export function InformeFacturacion({ filtro, habilitado }: PropiedadesInforme) {
  const consulta = useQuery({
    queryKey: clavesReportes.reporteVentas(filtro),
    queryFn: function () {
      return obtenerReporteVentas(filtro);
    },
    enabled: habilitado,
  });

  let contenido;
  if (!habilitado) {
    contenido = null;
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando facturación…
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
  } else if (consulta.data.cantidad === 0) {
    contenido = <EstadoVacio mensaje="No hay facturas en este período" />;
  } else {
    contenido = <ResumenVentas reporte={consulta.data} />;
  }

  return (
    <section aria-labelledby="titulo-facturacion" className="flex flex-col gap-4">
      <h2 id="titulo-facturacion" className="text-subtitulo font-semibold text-texto">
        Facturación por período
      </h2>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Facturas emitidas en el período, sin incluir las anuladas. Fechas en hora de Bogotá.
      </p>
      {contenido}
    </section>
  );
}
