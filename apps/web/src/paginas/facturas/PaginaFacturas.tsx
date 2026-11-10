import { ESTADOS_FACTURA, type EstadoFactura, type ResumenFacturaListado } from '@almacenity/tipos';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Link, useLocation } from 'react-router';
import { clavesVentas, listarFacturas } from '../../api/ventas';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { ESTADOS_FACTURA_ETIQUETA } from './estados';
import { rutaFactura, type EstadoDesdeFacturas } from './navegacion';
import { SelectorClienteFactura } from './SelectorClienteFactura';

const PARAMETRO_ESTADO = 'estado';
const PARAMETRO_DESDE = 'desde';
const PARAMETRO_HASTA = 'hasta';
const PARAMETRO_CLIENTE = 'clienteId';
const PATRON_ID = /^[1-9]\d*$/;
const MAXIMO_ID = 2147483647;
const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MENSAJE_RANGO_INVALIDO = 'La fecha desde no puede ser posterior a la fecha hasta';
const CLASES_FILTRO =
  'min-h-12 shrink-0 rounded-full border-[1.5px] px-4 text-cuerpo-pequeno whitespace-nowrap';
const CLASES_FILTRO_ACTIVO = `${CLASES_FILTRO} border-primario-hover bg-primario-suave font-semibold text-on-primario-suave`;
const CLASES_FILTRO_INACTIVO = `${CLASES_FILTRO} border-borde-interactivo bg-superficie font-medium text-texto`;

const FILTROS: { valor: EstadoFactura | undefined; etiqueta: string; vacio: string }[] = [
  { valor: undefined, etiqueta: 'Todas', vacio: 'No hay facturas pendientes ni pagadas' },
  { valor: 'pendiente', etiqueta: 'Pendientes', vacio: 'No hay facturas pendientes' },
  { valor: 'pagada', etiqueta: 'Pagadas', vacio: 'No hay facturas pagadas' },
  { valor: 'anulada', etiqueta: 'Anuladas', vacio: 'No hay facturas anuladas' },
];

function leerEstado(valor: string | null): EstadoFactura | undefined {
  return ESTADOS_FACTURA.find(function (estado) {
    return estado === valor;
  });
}

function leerFecha(valor: string | null): string {
  if (!valor || !PATRON_FECHA.test(valor)) {
    return '';
  }
  const instante = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(instante.getTime()) && instante.toISOString().startsWith(valor) ? valor : '';
}

function leerClienteId(valor: string | null): number | undefined {
  if (!valor || !PATRON_ID.test(valor)) {
    return undefined;
  }
  const id = Number(valor);
  return id <= MAXIMO_ID ? id : undefined;
}

function describirTotal(total: number): string {
  return total === 1 ? '1 factura' : `${total} facturas`;
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto">{valor}</dd>
    </>
  );
}

interface PropiedadesTarjetaFactura {
  factura: ResumenFacturaListado;
  estadoNavegacion: EstadoDesdeFacturas;
}

function TarjetaFactura({ factura, estadoNavegacion }: PropiedadesTarjetaFactura) {
  const estado = ESTADOS_FACTURA_ETIQUETA[factura.estado];
  return (
    <li aria-label={`Factura #${factura.numero}`}>
      <Link
        to={rutaFactura(factura.numero)}
        state={estadoNavegacion}
        aria-label={`Ver factura #${factura.numero}`}
        className="flex min-h-12 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 hover:border-borde-interactivo"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-cuerpo-destacado font-semibold text-texto">
            Factura #{factura.numero}
          </h2>
          <Etiqueta variante={estado.variante}>{estado.etiqueta}</Etiqueta>
        </div>
        <p className="break-words text-texto">{factura.cliente.nombre}</p>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
          <Dato etiqueta="Pedido" valor={`Pedido #${factura.pedido.numero}`} />
          <Dato etiqueta="Fecha" valor={formatearFecha(factura.fecha)} />
          <Dato
            etiqueta="Vencimiento"
            valor={
              factura.fechaVencimiento ? formatearFecha(factura.fechaVencimiento) : 'No aplica'
            }
          />
          <Dato etiqueta="Total" valor={formatearPesos(factura.total)} />
          <dt className="font-semibold text-texto">Saldo</dt>
          <dd className="text-right font-bold text-texto tabular-nums">
            {formatearPesos(factura.saldo)}
          </dd>
        </dl>
      </Link>
    </li>
  );
}

export function PaginaFacturas() {
  useTituloDocumento('Facturas');
  const ubicacion = useLocation();
  const estadoNavegacion: EstadoDesdeFacturas = { busquedaFacturas: ubicacion.search };
  const { parametros, actualizarParametro } = useFiltrosUrl();
  const estado = leerEstado(parametros.get(PARAMETRO_ESTADO));
  const filtroActivo =
    FILTROS.find(function (filtro) {
      return filtro.valor === estado;
    }) ?? FILTROS[0];
  const desde = leerFecha(parametros.get(PARAMETRO_DESDE));
  const hasta = leerFecha(parametros.get(PARAMETRO_HASTA));
  const clienteId = leerClienteId(parametros.get(PARAMETRO_CLIENTE));
  const cambiarCliente = useCallback(
    function (id: number | undefined) {
      actualizarParametro(PARAMETRO_CLIENTE, id === undefined ? '' : String(id));
    },
    [actualizarParametro],
  );
  const rangoInvalido = desde !== '' && hasta !== '' && desde > hasta;
  const filtroFechas = { desde: desde || undefined, hasta: hasta || undefined };

  const consulta = useInfiniteQuery({
    queryKey: clavesVentas.listaFacturas({ estado, clienteId, ...filtroFechas }),
    queryFn: function ({ pageParam }) {
      return listarFacturas({ estado, clienteId, ...filtroFechas, pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
    enabled: !rangoInvalido,
  });

  const paginas = consulta.data?.pages ?? [];
  const facturas = paginas.flatMap(function (pagina) {
    return pagina.facturas;
  });

  let contenido;
  if (rangoInvalido) {
    contenido = null;
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando facturas…
      </p>
    );
  } else if (consulta.isError && facturas.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (facturas.length === 0) {
    contenido = (
      <EstadoVacio
        mensaje={`${filtroActivo.vacio}${clienteId === undefined ? '' : ' de este cliente'}${
          desde || hasta ? ' en estas fechas' : ''
        }`}
      />
    );
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul aria-label="Facturas" className="flex flex-col gap-3">
          {facturas.map(function (factura) {
            return (
              <TarjetaFactura
                key={factura.numero}
                factura={factura}
                estadoNavegacion={estadoNavegacion}
              />
            );
          })}
        </ul>
        {consulta.isFetchNextPageError ? (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.fetchNextPage();
            }}
          />
        ) : (
          consulta.hasNextPage && (
            <button
              type="button"
              disabled={consulta.isFetchingNextPage}
              onClick={function () {
                void consulta.fetchNextPage();
              }}
              className={`${CLASES_BOTON_SECUNDARIO} self-center`}
            >
              {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </button>
          )
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Facturas</h1>
      <div
        role="group"
        aria-label="Filtrar por estado"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {FILTROS.map(function (filtro) {
          const seleccionado = filtro === filtroActivo;
          return (
            <button
              key={filtro.etiqueta}
              type="button"
              aria-pressed={seleccionado}
              onClick={function () {
                actualizarParametro(PARAMETRO_ESTADO, filtro.valor ?? '');
              }}
              className={seleccionado ? CLASES_FILTRO_ACTIVO : CLASES_FILTRO_INACTIVO}
            >
              {filtro.etiqueta}
            </button>
          );
        })}
      </div>
      <div className="sm:max-w-md">
        <SelectorClienteFactura clienteId={clienteId} alCambiar={cambiarCliente} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="facturas-desde" className={CLASES_ETIQUETA}>
            Desde
          </label>
          <input
            id="facturas-desde"
            type="date"
            value={desde}
            aria-invalid={rangoInvalido ? true : undefined}
            aria-describedby={rangoInvalido ? 'facturas-rango-error' : undefined}
            onChange={function (evento) {
              actualizarParametro(PARAMETRO_DESDE, evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="facturas-hasta" className={CLASES_ETIQUETA}>
            Hasta
          </label>
          <input
            id="facturas-hasta"
            type="date"
            value={hasta}
            onChange={function (evento) {
              actualizarParametro(PARAMETRO_HASTA, evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        {rangoInvalido && (
          <p id="facturas-rango-error" className="col-span-2 text-cuerpo-pequeno text-error-texto">
            {MENSAJE_RANGO_INVALIDO}
          </p>
        )}
      </div>
      {contenido}
    </div>
  );
}
