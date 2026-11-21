import type { FacturaPorCobrarListada, RespuestaRegistrarPago } from '@almacenity/tipos';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clavesFinanzas, listarFacturasPorCobrar } from '../../api/finanzas';
import { clavesVentas } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha } from '../../utilidades/fechas';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearPesos } from '../../utilidades/formato';
import { useValorDiferido } from '../../utilidades/useValorDiferido';
import { anchoBarraPagada, formatearPorcentajePagado, porcentajePagado } from './avancePago';
import { DialogoCobroFactura } from './DialogoCobroFactura';
import { ListaFacturasCompletadas } from './ListaFacturasCompletadas';
import { AreaResumen, ResumenFacturasPorCobrar } from './ResumenFacturasPorCobrar';
import { mensajeCobroRegistrado } from './textos';

const ESPERA_BUSQUEDA_MS = 300;
const MAXIMO_BUSQUEDA = 100;

type PestanaFacturas = 'pendientes' | 'completadas';

const PESTANAS_FACTURAS: { id: PestanaFacturas; etiqueta: string }[] = [
  { id: 'pendientes', etiqueta: 'Pendientes' },
  { id: 'completadas', etiqueta: 'Completadas' },
];

function describirTotal(total: number): string {
  return total === 1 ? '1 factura por cobrar' : `${total} facturas por cobrar`;
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto tabular-nums">{valor}</dd>
    </>
  );
}

function Monto({ etiqueta, valor, clase }: { etiqueta: string; valor: number; clase: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 px-3 py-2 @xs:flex-col @xs:items-center @xs:justify-start @xs:gap-1 @xs:text-center">
      <dt className="text-etiqueta font-semibold text-texto-suave uppercase">{etiqueta}</dt>
      <dd className={`min-w-0 break-words text-cuerpo-destacado font-bold tabular-nums ${clase}`}>
        {formatearPesos(valor)}
      </dd>
    </div>
  );
}

function AvancePago({
  numero,
  abonado,
  total,
}: {
  numero: number;
  abonado: number;
  total: number;
}) {
  const porcentaje = porcentajePagado(abonado, total);
  const ancho = anchoBarraPagada(porcentaje);
  const texto = formatearPorcentajePagado(porcentaje);
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={`Pagado de la factura #${numero}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ancho}
        aria-valuetext={`${texto} pagado`}
        className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-borde"
      >
        <div className="h-full rounded-full bg-exito" style={{ width: `${ancho}%` }} />
      </div>
      <span
        aria-hidden="true"
        className="shrink-0 text-cuerpo-pequeno font-semibold text-texto-suave tabular-nums"
      >
        {texto}
      </span>
    </div>
  );
}

interface PropiedadesTarjetaCobro {
  factura: FacturaPorCobrarListada;
  alRegistrar: (respuesta: RespuestaRegistrarPago) => void;
}

function TarjetaCobro({ factura, alRegistrar }: PropiedadesTarjetaCobro) {
  const [dialogoAbierto, asignarDialogoAbierto] = useState(false);
  const disparador = useRef<HTMLButtonElement>(null);
  const sinDisponible = factura.disponible <= 0;

  function cerrarDialogo() {
    asignarDialogoAbierto(false);
    disparador.current?.focus();
  }
  return (
    <li
      aria-label={`Factura #${factura.numero}`}
      className="@container flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-cuerpo-pequeno font-semibold text-texto-suave">
          Factura #{factura.numero}
        </h3>
        <p className="break-words text-cuerpo-destacado font-semibold text-texto">
          {factura.cliente.nombre}
        </p>
      </div>
      <dl
        aria-label={`Montos de la factura #${factura.numero}`}
        className="grid grid-cols-1 divide-y divide-borde rounded-md bg-fondo @xs:grid-cols-3 @xs:divide-x @xs:divide-y-0"
      >
        <Monto etiqueta="Total" valor={factura.total} clase="text-texto" />
        <Monto etiqueta="Abonado" valor={factura.totalAbonado} clase="text-exito-texto" />
        <Monto etiqueta="Saldo" valor={factura.saldo} clase="text-error-texto" />
      </dl>
      <AvancePago numero={factura.numero} abonado={factura.totalAbonado} total={factura.total} />
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Pedido" valor={`Pedido #${factura.pedido.numero}`} />
        <Dato etiqueta="Fecha" valor={formatearFecha(factura.fecha)} />
        <Dato
          etiqueta="Vencimiento"
          valor={factura.fechaVencimiento ? formatearFecha(factura.fechaVencimiento) : 'No aplica'}
        />
        <Dato etiqueta="Pagos pendientes" valor={formatearPesos(factura.pagosPendientes)} />
      </dl>
      {factura.puedeRegistrarCobro && (
        <div className="mt-auto">
          {sinDisponible ? (
            <p className="text-cuerpo-pequeno text-texto-suave">
              Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.
            </p>
          ) : (
            <button
              ref={disparador}
              type="button"
              aria-label={`Registrar abono o pago de la factura #${factura.numero}`}
              aria-haspopup="dialog"
              onClick={function () {
                asignarDialogoAbierto(true);
              }}
              className={`${CLASES_BOTON_PRINCIPAL} w-full`}
            >
              <Wallet size={TAMANO_ICONO.control} aria-hidden="true" />
              Registrar abono o pago
            </button>
          )}
          {dialogoAbierto && (
            <DialogoCobroFactura
              numero={factura.numero}
              alCerrar={cerrarDialogo}
              alRegistrar={function (respuesta) {
                asignarDialogoAbierto(false);
                alRegistrar(respuesta);
              }}
            />
          )}
        </div>
      )}
    </li>
  );
}

export function BandejaFacturasPorCobrar({ soloConsulta }: { soloConsulta: boolean }) {
  const clienteConsultas = useQueryClient();
  const [exito, asignarExito] = useState('');
  const registraPropias = useTienePermiso('cobros.registrar');
  const registraTodas = useTienePermiso('cobros.registrar_todos');
  const [texto, asignarTexto] = useState('');
  const [pestana, asignarPestana] = useState<PestanaFacturas>('pendientes');
  const pestanas = useRef<Record<PestanaFacturas, HTMLButtonElement | null>>({
    pendientes: null,
    completadas: null,
  });
  const busqueda = useValorDiferido(texto.trim(), ESPERA_BUSQUEDA_MS);
  const busquedaAnterior = useRef(busqueda);
  const clave = clavesFinanzas.listaFacturasPorCobrar({ busqueda });
  const consulta = useInfiniteQuery({
    queryKey: clave,
    enabled: pestana === 'pendientes',
    queryFn: function ({ pageParam }) {
      return listarFacturasPorCobrar(
        busqueda ? { pagina: pageParam, busqueda } : { pagina: pageParam },
      );
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  useEffect(
    function () {
      const anterior = busquedaAnterior.current;
      if (anterior !== busqueda) {
        busquedaAnterior.current = busqueda;
        clienteConsultas.removeQueries({
          queryKey: clavesFinanzas.listaFacturasPorCobrar({ busqueda: anterior }),
          exact: true,
        });
        clienteConsultas.removeQueries({
          queryKey: clavesFinanzas.listaFacturasCompletadas({ busqueda: anterior }),
          exact: true,
        });
      }
    },
    [busqueda, clienteConsultas],
  );

  function elegirPestana(siguiente: PestanaFacturas) {
    asignarPestana(siguiente);
    pestanas.current[siguiente]?.focus();
  }

  function alPresionarPestana(evento: KeyboardEvent<HTMLButtonElement>) {
    if (evento.key === 'ArrowRight' || evento.key === 'ArrowLeft') {
      evento.preventDefault();
      elegirPestana(pestana === 'pendientes' ? 'completadas' : 'pendientes');
    }
  }

  function limpiarBusqueda() {
    asignarTexto('');
  }

  const buscador = (
    <div className="flex h-full min-w-0 flex-col justify-center gap-1 rounded-lg border border-borde bg-superficie p-4">
      <label htmlFor="busqueda-facturas-por-cobrar" className={CLASES_ETIQUETA}>
        Buscar por cliente o teléfono
      </label>
      <input
        id="busqueda-facturas-por-cobrar"
        type="search"
        autoComplete="off"
        maxLength={MAXIMO_BUSQUEDA}
        value={texto}
        onChange={function (evento) {
          asignarTexto(evento.target.value);
        }}
        className={`${CLASES_CONTROL} w-full`}
      />
    </div>
  );

  function alRegistrar(respuesta: RespuestaRegistrarPago) {
    const numero = respuesta.factura.numero;
    asignarExito(mensajeCobroRegistrado(respuesta));
    void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.facturasPorCobrar });
    void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.cobroFactura(numero) });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.factura(numero) });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.facturas });
    void clienteConsultas.invalidateQueries({
      queryKey:
        respuesta.pago.medio === 'transferencia'
          ? clavesFinanzas.transferenciasPendientes
          : clavesFinanzas.efectivoPendiente,
    });
  }

  const paginas = consulta.data?.pages ?? [];
  const facturas = paginas.flatMap(function (pagina) {
    return pagina.facturas;
  });
  const ultimaPagina = paginas.length > 0 ? paginas[paginas.length - 1] : null;

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando cobros…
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
  } else if (facturas.length === 0 && busqueda) {
    contenido = (
      <EstadoVacio
        mensaje={`Ninguna factura por cobrar coincide con “${busqueda}”`}
        accion={
          <button type="button" onClick={limpiarBusqueda} className={CLASES_BOTON_SECUNDARIO}>
            Limpiar búsqueda
          </button>
        }
      />
    );
  } else if (facturas.length === 0) {
    contenido = (
      <EstadoVacio
        mensaje={soloConsulta ? 'No hay facturas por cobrar' : 'No tienes facturas por cobrar'}
      />
    );
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul
          aria-label="Facturas por cobrar"
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3"
        >
          {facturas.map(function (factura) {
            return (
              <TarjetaCobro key={factura.numero} factura={factura} alRegistrar={alRegistrar} />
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
              className={`${CLASES_BOTON_SECUNDARIO} w-full sm:w-auto sm:self-center`}
            >
              {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </button>
          )
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby="titulo-facturas-por-cobrar"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <h2 id="titulo-facturas-por-cobrar" className="text-subtitulo font-semibold text-texto">
        Facturas por cobrar
      </h2>
      {soloConsulta && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Facturas de pedidos entregados por todos los repartidores.
          {!registraTodas &&
            (registraPropias
              ? ' Puedes registrar cobros de las facturas que entregaste; las demás son solo de consulta.'
              : ' Solo consulta: el cobro lo registra el repartidor.')}
        </p>
      )}
      {exito && <AvisoExito mensaje={exito} />}
      <div
        role="tablist"
        aria-label="Estado de las facturas"
        className="flex gap-1 border-b border-borde"
      >
        {PESTANAS_FACTURAS.map(function (opcion) {
          const seleccionada = opcion.id === pestana;
          return (
            <button
              key={opcion.id}
              ref={function (elemento) {
                pestanas.current[opcion.id] = elemento;
              }}
              id={`pestana-facturas-${opcion.id}`}
              type="button"
              role="tab"
              aria-selected={seleccionada}
              aria-controls={`panel-facturas-${opcion.id}`}
              tabIndex={seleccionada ? 0 : -1}
              onClick={function () {
                elegirPestana(opcion.id);
              }}
              onKeyDown={alPresionarPestana}
              className={
                seleccionada
                  ? '-mb-px min-h-12 border-b-2 border-primario px-3 text-cuerpo-pequeno font-semibold text-texto'
                  : 'min-h-12 px-3 text-cuerpo-pequeno text-texto-suave hover:text-texto'
              }
            >
              {opcion.etiqueta}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`panel-facturas-${pestana}`}
        aria-labelledby={`pestana-facturas-${pestana}`}
        className="flex min-w-0 flex-col gap-4"
      >
        {pestana === 'pendientes' ? (
          <>
            <AreaResumen
              metricas={
                !consulta.isPending && ultimaPagina ? (
                  <ResumenFacturasPorCobrar pagina={ultimaPagina} />
                ) : null
              }
              buscador={buscador}
            />
            {contenido}
          </>
        ) : (
          <ListaFacturasCompletadas
            busqueda={busqueda}
            alLimpiarBusqueda={limpiarBusqueda}
            buscador={buscador}
          />
        )}
      </div>
    </section>
  );
}
