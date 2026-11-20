import type { RespuestaConfirmarTransferencia, TransferenciaPendiente } from '@almacenity/tipos';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { clavesFinanzas, listarTransferenciasPendientes } from '../../api/finanzas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { ConfirmacionTransferencia } from './ConfirmacionTransferencia';
import { mensajeTransferenciaConfirmada } from './textos';

function describirTotal(total: number): string {
  return total === 1 ? '1 transferencia pendiente' : `${total} transferencias pendientes`;
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto">{valor}</dd>
    </>
  );
}

interface PropiedadesTarjetaTransferencia {
  transferencia: TransferenciaPendiente;
  alConfirmar: (respuesta: RespuestaConfirmarTransferencia) => void;
}

function TarjetaTransferencia({ transferencia, alConfirmar }: PropiedadesTarjetaTransferencia) {
  return (
    <li
      aria-label={`Transferencia #${transferencia.id}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-cuerpo-destacado font-semibold text-texto">
            Factura #{transferencia.factura.numero}
          </h3>
          <p className="break-words text-texto">{transferencia.cliente.nombre}</p>
        </div>
        <span className="text-precio font-bold text-texto tabular-nums">
          {formatearPesos(transferencia.monto)}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Fecha" valor={formatearFechaHora(transferencia.fecha)} />
        <Dato etiqueta="Pedido" valor={`Pedido #${transferencia.pedido.numero}`} />
        <Dato etiqueta="Recibido por" valor={transferencia.recibidoPor.nombre} />
      </dl>
      <div className="mt-auto">
        <ConfirmacionTransferencia transferencia={transferencia} alConfirmar={alConfirmar} />
      </div>
    </li>
  );
}

export function BandejaTransferencias() {
  const clienteConsultas = useQueryClient();
  const [exito, asignarExito] = useState('');
  const consulta = useInfiniteQuery({
    queryKey: clavesFinanzas.listaTransferenciasPendientes({}),
    queryFn: function ({ pageParam }) {
      return listarTransferenciasPendientes({ pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  function alConfirmar(respuesta: RespuestaConfirmarTransferencia) {
    asignarExito(mensajeTransferenciaConfirmada(respuesta));
    void clienteConsultas.invalidateQueries({
      queryKey: clavesFinanzas.transferenciasPendientes,
    });
    void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.facturasPorCobrar });
  }

  const paginas = consulta.data?.pages ?? [];
  const transferencias = paginas.flatMap(function (pagina) {
    return pagina.transferencias;
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando transferencias…
      </p>
    );
  } else if (consulta.isError && transferencias.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (transferencias.length === 0) {
    contenido = <EstadoVacio mensaje="No hay transferencias pendientes de confirmar" />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul
          aria-label="Transferencias pendientes"
          className="grid gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3"
        >
          {transferencias.map(function (transferencia) {
            return (
              <TarjetaTransferencia
                key={transferencia.id}
                transferencia={transferencia}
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
      aria-labelledby="titulo-transferencias-pendientes"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <h2 id="titulo-transferencias-pendientes" className="text-subtitulo font-semibold text-texto">
        Transferencias pendientes
      </h2>
      {exito && <AvisoExito mensaje={exito} />}
      {contenido}
    </section>
  );
}
