import type { FiltroReporteVentas } from '@almacenity/tipos';
import { useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { hoyEnZona } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { InformeFacturacion } from './InformeFacturacion';
import { InformeProductos } from './InformeProductos';
import { InformeUtilidad } from './InformeUtilidad';
import { SeccionResumen } from './SeccionResumen';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PARAMETRO_DESDE = 'desde';
const PARAMETRO_HASTA = 'hasta';
const MENSAJE_RANGO_INVERTIDO = 'La fecha desde no puede ser posterior a la fecha hasta';
const MENSAJE_FECHAS_INCOMPLETAS = 'Elige una fecha desde y una fecha hasta válidas';
const ID_ERROR_RANGO = 'reporte-rango-error';

type ParametroFecha = typeof PARAMETRO_DESDE | typeof PARAMETRO_HASTA;

export type SeccionReportes = 'resumen' | 'facturacion' | 'productos';

const NAVEGACION: { seccion: SeccionReportes; ruta: string; etiqueta: string }[] = [
  { seccion: 'resumen', ruta: '/reportes', etiqueta: 'Resumen' },
  { seccion: 'facturacion', ruta: '/reportes/facturacion', etiqueta: 'Facturación' },
  { seccion: 'productos', ruta: '/reportes/productos', etiqueta: 'Productos' },
];

function NavegacionReportes({ actual }: { actual: SeccionReportes }) {
  const { search } = useLocation();
  return (
    <nav aria-label="Secciones de reportes">
      <ul className="flex gap-2 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-borde)]">
        {NAVEGACION.map(function (entrada) {
          const activa = entrada.seccion === actual;
          return (
            <li key={entrada.seccion} className="shrink-0">
              <Link
                to={{ pathname: entrada.ruta, search }}
                aria-current={activa ? 'page' : undefined}
                className={`flex min-h-12 items-center border-b-2 px-4 text-cuerpo whitespace-nowrap ${
                  activa
                    ? 'border-primario font-semibold text-primario'
                    : 'border-transparent text-texto-suave hover:text-texto'
                }`}
              >
                {entrada.etiqueta}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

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

export function PaginaReportes({ seccion }: { seccion: SeccionReportes }) {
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
  const veCostos = useTienePermiso('costos.ver');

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

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <h1 className="text-titulo font-bold text-texto">Reportes</h1>
        <NavegacionReportes actual={seccion} />
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:max-w-md">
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
      {seccion === 'resumen' && <SeccionResumen filtro={filtro} habilitado={!errorRango} />}
      {seccion === 'facturacion' && (
        <>
          <InformeFacturacion filtro={filtro} habilitado={!errorRango} />
          {veCostos && <InformeUtilidad filtro={filtro} habilitado={!errorRango} />}
        </>
      )}
      {seccion === 'productos' && <InformeProductos filtro={filtro} habilitado={!errorRango} />}
    </div>
  );
}
