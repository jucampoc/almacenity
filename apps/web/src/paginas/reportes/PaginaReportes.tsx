import type { FiltroReporteVentas, ReporteVentas } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { clavesReportes, obtenerReporteVentas } from '../../api/reportes';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha, hoyEnZona } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PARAMETRO_DESDE = 'desde';
const PARAMETRO_HASTA = 'hasta';
const MENSAJE_RANGO_INVERTIDO = 'La fecha desde no puede ser posterior a la fecha hasta';
const MENSAJE_FECHAS_INCOMPLETAS = 'Elige una fecha desde y una fecha hasta válidas';
const ID_ERROR_RANGO = 'reporte-rango-error';

type ParametroFecha = typeof PARAMETRO_DESDE | typeof PARAMETRO_HASTA;

function leerFecha(valor: string): string | undefined {
  if (!PATRON_FECHA.test(valor)) {
    return undefined;
  }
  const instante = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(instante.getTime()) && instante.toISOString().startsWith(valor)
    ? valor
    : undefined;
}

function rangoInicial(): FiltroReporteVentas {
  const hoy = hoyEnZona();
  return { desde: `${hoy.slice(0, 8)}01`, hasta: hoy };
}

function formatearDia(fecha: string): string {
  return formatearFecha(`${fecha}T12:00:00.000-05:00`);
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

export function PaginaReportes() {
  useTituloDocumento('Reportes');
  const [parametros, asignarParametros] = useSearchParams();
  const inicial = rangoInicial();
  const textoDesde = parametros.get(PARAMETRO_DESDE);
  const textoHasta = parametros.get(PARAMETRO_HASTA);
  const desde = textoDesde === null ? inicial.desde : leerFecha(textoDesde);
  const hasta = textoHasta === null ? inicial.hasta : leerFecha(textoHasta);
  const incompleto = desde === undefined || hasta === undefined;
  const invertido = !incompleto && desde > hasta;
  const filtro: FiltroReporteVentas = { desde: desde ?? '', hasta: hasta ?? '' };
  const faltaEnUrl = textoDesde === null || textoHasta === null;

  useEffect(
    function () {
      if (!faltaEnUrl) {
        return;
      }
      asignarParametros(
        function (anteriores) {
          const siguientes = new URLSearchParams(anteriores);
          const valores = rangoInicial();
          if (!siguientes.has(PARAMETRO_DESDE)) {
            siguientes.set(PARAMETRO_DESDE, valores.desde);
          }
          if (!siguientes.has(PARAMETRO_HASTA)) {
            siguientes.set(PARAMETRO_HASTA, valores.hasta);
          }
          return siguientes;
        },
        { replace: true },
      );
    },
    [faltaEnUrl, asignarParametros],
  );

  const consulta = useQuery({
    queryKey: clavesReportes.reporteVentas(filtro),
    queryFn: function () {
      return obtenerReporteVentas(filtro);
    },
    enabled: !incompleto && !invertido,
  });

  function cambiarFecha(parametro: ParametroFecha, valor: string) {
    asignarParametros(
      function (anteriores) {
        const siguientes = new URLSearchParams(anteriores);
        siguientes.set(parametro, valor);
        return siguientes;
      },
      { replace: true },
    );
  }

  const errorRango = incompleto
    ? MENSAJE_FECHAS_INCOMPLETAS
    : invertido
      ? MENSAJE_RANGO_INVERTIDO
      : '';

  let contenido;
  if (errorRango) {
    contenido = null;
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando reporte…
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
    <div className="flex flex-col gap-6">
      <h1 className="text-titulo font-bold text-texto">Facturación por período</h1>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Facturas emitidas en el período, sin incluir las anuladas. Fechas en hora de Bogotá.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="reporte-desde" className={CLASES_ETIQUETA}>
            Desde
          </label>
          <input
            id="reporte-desde"
            type="date"
            value={desde ?? ''}
            aria-invalid={errorRango ? true : undefined}
            aria-describedby={errorRango ? ID_ERROR_RANGO : undefined}
            onChange={function (evento) {
              cambiarFecha(PARAMETRO_DESDE, evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="reporte-hasta" className={CLASES_ETIQUETA}>
            Hasta
          </label>
          <input
            id="reporte-hasta"
            type="date"
            value={hasta ?? ''}
            aria-invalid={errorRango ? true : undefined}
            aria-describedby={errorRango ? ID_ERROR_RANGO : undefined}
            onChange={function (evento) {
              cambiarFecha(PARAMETRO_HASTA, evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        {errorRango && (
          <p
            id={ID_ERROR_RANGO}
            role="alert"
            className="col-span-2 text-cuerpo-pequeno text-error-texto"
          >
            {errorRango}
          </p>
        )}
      </div>
      {contenido}
    </div>
  );
}
