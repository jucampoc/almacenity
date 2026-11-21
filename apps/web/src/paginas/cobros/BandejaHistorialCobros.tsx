import type { PagoHistorialCobro, RespuestaConfirmarTransferencia } from '@almacenity/tipos';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { clavesFinanzas, listarHistorialCobros } from '../../api/finanzas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { useValorDiferido } from '../../utilidades/useValorDiferido';
import { ConfirmacionTransferencia } from './ConfirmacionTransferencia';
import { invalidarTrasConfirmarTransferencia } from './confirmacionTransferencia';
import { EtiquetaEstadoPago } from './HistorialPagos';
import { ETIQUETAS_MEDIO, mensajeTransferenciaConfirmada } from './textos';

const POR_PAGINA = 20;
const ESPERA_BUSQUEDA_MS = 300;
const MAXIMO_BUSQUEDA = 100;

function describirTotal(total: number): string {
  return total === 1 ? '1 cobro registrado' : `${total} cobros registrados`;
}

interface PropiedadesTarjetaPago {
  pago: PagoHistorialCobro;
  puedeConfirmar: boolean;
  alConfirmar: (respuesta: RespuestaConfirmarTransferencia) => void;
}

function TarjetaPago({ pago, puedeConfirmar, alConfirmar }: PropiedadesTarjetaPago) {
  const confirmable =
    puedeConfirmar && pago.estado === 'pendiente' && pago.medio === 'transferencia';
  return (
    <li
      aria-label={`Cobro de ${formatearPesos(pago.monto)} en la factura #${pago.factura.numero}`}
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-cuerpo-destacado font-semibold text-texto tabular-nums">
          {formatearPesos(pago.monto)}
        </span>
        <EtiquetaEstadoPago estado={pago.estado} />
      </div>
      <p className="text-cuerpo-pequeno text-texto-suave">
        {ETIQUETAS_MEDIO[pago.medio]} · {formatearFechaHora(pago.fecha)}
      </p>
      <p className="break-words text-cuerpo font-semibold text-texto">{pago.cliente.nombre}</p>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Factura #{pago.factura.numero} · Pedido #{pago.pedido.numero}
      </p>
      {pago.nota && (
        <p className="break-words whitespace-pre-line text-cuerpo-pequeno text-texto">
          {pago.nota}
        </p>
      )}
      <p className="mt-auto break-words text-cuerpo-pequeno text-texto-suave">
        Recibido por <span className="text-texto">{pago.recibidoPor.nombre}</span>
      </p>
      {confirmable && <ConfirmacionTransferencia transferencia={pago} alConfirmar={alConfirmar} />}
    </li>
  );
}

export function BandejaHistorialCobros() {
  const clienteConsultas = useQueryClient();
  const [texto, asignarTexto] = useState('');
  const [exito, asignarExito] = useState('');
  const puedeConfirmar = useTienePermiso('pagos.confirmar');
  const busqueda = useValorDiferido(texto.trim(), ESPERA_BUSQUEDA_MS);
  const busquedaAnterior = useRef(busqueda);
  const consulta = useInfiniteQuery({
    queryKey: clavesFinanzas.listaHistorialCobros({ busqueda }),
    queryFn: function ({ pageParam }) {
      return listarHistorialCobros(
        busqueda
          ? { pagina: pageParam, porPagina: POR_PAGINA, busqueda }
          : { pagina: pageParam, porPagina: POR_PAGINA },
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
          queryKey: clavesFinanzas.listaHistorialCobros({ busqueda: anterior }),
          exact: true,
        });
      }
    },
    [busqueda, clienteConsultas],
  );

  function alConfirmar(respuesta: RespuestaConfirmarTransferencia) {
    asignarExito(mensajeTransferenciaConfirmada(respuesta));
    invalidarTrasConfirmarTransferencia(clienteConsultas);
  }

  const paginas = consulta.data?.pages ?? [];
  const pagos = paginas.flatMap(function (pagina) {
    return pagina.pagos;
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando historial de cobros…
      </p>
    );
  } else if (consulta.isError && pagos.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (pagos.length === 0 && busqueda) {
    contenido = (
      <EstadoVacio
        mensaje={`Ningún cobro coincide con “${busqueda}”`}
        accion={
          <button
            type="button"
            onClick={function () {
              asignarTexto('');
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Limpiar búsqueda
          </button>
        }
      />
    );
  } else if (pagos.length === 0) {
    contenido = <EstadoVacio mensaje="Aún no hay cobros registrados" />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul
          aria-label="Historial de cobros"
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3"
        >
          {pagos.map(function (pago) {
            return (
              <TarjetaPago
                key={pago.id}
                pago={pago}
                puedeConfirmar={puedeConfirmar}
                alConfirmar={alConfirmar}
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
      aria-labelledby="titulo-historial-cobros"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-end @3xl:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="titulo-historial-cobros" className="text-subtitulo font-semibold text-texto">
            Historial de cobros
          </h2>
          <p className="text-cuerpo-pequeno text-texto-suave">
            Cada pago registrado en las facturas, del más reciente al más antiguo.
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-1 @3xl:w-96 @3xl:shrink-0">
          <label htmlFor="busqueda-historial-cobros" className={CLASES_ETIQUETA}>
            Buscar por cliente o teléfono
          </label>
          <input
            id="busqueda-historial-cobros"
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
      </div>
      {exito && <AvisoExito mensaje={exito} />}
      {contenido}
    </section>
  );
}
