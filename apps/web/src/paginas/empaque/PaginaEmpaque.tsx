import type { PedidoEmpacado, PedidoPorEmpacar } from '@almacenity/tipos';
import { isCancelledError, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { clavesVentas, listarPedidosPorEmpacar } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CLASES_BOTON_SECUNDARIO, CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { AjustesNotificaciones } from '../../notificaciones/AjustesNotificaciones';
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { contarEmpacadas, describirAvance, retirarDeLaCola } from './colaEmpaque';
import { DetalleEmpaque } from './DetalleEmpaque';

const PARAMETRO_PEDIDO = 'pedido';
const CLASES_AVISO = 'rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto';

type ActualizacionTrasConflicto = 'actualizando' | 'actualizada' | 'fallida';

function describirTotal(total: number): string {
  return total === 1 ? '1 pedido por empacar' : `${total} pedidos por empacar`;
}

function describirResultado(resultado: PedidoEmpacado): string {
  const partes = [`Pedido #${resultado.numero} marcado como empacado`];
  if (resultado.fechaEmpaque) {
    partes.push(`el ${formatearFechaHora(resultado.fechaEmpaque)}`);
  }
  if (resultado.empacador) {
    partes.push(`por ${resultado.empacador.nombre}`);
  }
  return partes.join(' ');
}

function leerNumero(valor: string | null): number | null {
  if (valor === null || !/^\d{1,9}$/.test(valor)) {
    return null;
  }
  const numero = Number(valor);
  return numero > 0 ? numero : null;
}

interface PropiedadesElementoCola {
  pedido: PedidoPorEmpacar;
  seleccionado: boolean;
  alAbrir: () => void;
}

function ElementoCola({ pedido, seleccionado, alAbrir }: PropiedadesElementoCola) {
  const empacadas = contarEmpacadas(pedido);
  const completo = empacadas === pedido.lineas.length;
  return (
    <li>
      <button
        type="button"
        aria-label={`Pedido #${pedido.numero}, ${pedido.cliente.nombre}, ${describirAvance(empacadas, pedido.lineas.length)}`}
        aria-current={seleccionado ? 'true' : undefined}
        onClick={alAbrir}
        className={`flex min-h-12 w-full items-center gap-3 rounded-lg border p-4 text-left ${
          seleccionado
            ? 'border-primario bg-primario-suave'
            : 'border-borde bg-superficie hover:border-borde-interactivo'
        }`}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-cuerpo-destacado font-semibold text-texto">
              Pedido #{pedido.numero}
            </span>
            <span className="text-cuerpo-pequeno text-texto-suave">
              {formatearFecha(pedido.fecha)}
            </span>
          </span>
          <span className="break-words text-cuerpo text-texto">{pedido.cliente.nombre}</span>
          <span
            className={`text-cuerpo-pequeno ${completo ? 'text-exito-texto' : 'text-texto-suave'}`}
          >
            {describirAvance(empacadas, pedido.lineas.length)}
          </span>
        </span>
        <ChevronRight
          size={TAMANO_ICONO.control}
          className="shrink-0 text-texto-suave"
          aria-hidden="true"
        />
      </button>
    </li>
  );
}

export function PaginaEmpaque() {
  useTituloDocumento('Por empacar');
  const clienteConsultas = useQueryClient();
  const [parametros, asignarParametros] = useSearchParams();
  const [actualizacion, asignarActualizacion] = useState<ActualizacionTrasConflicto | null>(null);
  const [resultado, asignarResultado] = useState<PedidoEmpacado | null>(null);
  const ultimaActualizacion = useRef(0);
  const numeroSeleccionado = leerNumero(parametros.get(PARAMETRO_PEDIDO));

  function abrir(numero: number) {
    ultimaActualizacion.current += 1;
    asignarActualizacion(null);
    asignarResultado(null);
    asignarParametros(function (anteriores) {
      const siguientes = new URLSearchParams(anteriores);
      siguientes.set(PARAMETRO_PEDIDO, String(numero));
      return siguientes;
    });
  }

  function cerrar() {
    asignarParametros(
      function (anteriores) {
        const siguientes = new URLSearchParams(anteriores);
        siguientes.delete(PARAMETRO_PEDIDO);
        return siguientes;
      },
      { replace: true },
    );
  }

  async function retirar(numero: number) {
    cerrar();
    await clienteConsultas.cancelQueries({ queryKey: clavesVentas.porEmpacar });
    retirarDeLaCola(clienteConsultas, numero);
  }

  async function alEmpacar(empacado: PedidoEmpacado) {
    ultimaActualizacion.current += 1;
    asignarActualizacion(null);
    asignarResultado(empacado);
    await retirar(empacado.numero);
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.porEmpacar });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.pedido(empacado.numero) });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.resumenPedidos });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.entregas });
  }

  async function alCambiarEstadoPedido(numero: number) {
    asignarResultado(null);
    await retirar(numero);
    await actualizarLista();
  }

  async function actualizarLista(): Promise<void> {
    ultimaActualizacion.current += 1;
    const actual = ultimaActualizacion.current;
    asignarActualizacion('actualizando');
    await consultarLista(actual);
  }

  async function consultarLista(actual: number): Promise<void> {
    try {
      await clienteConsultas.invalidateQueries(
        { queryKey: clavesVentas.porEmpacar },
        { throwOnError: true },
      );
    } catch (motivo) {
      if (isCancelledError(motivo) && actual === ultimaActualizacion.current) {
        await consultarLista(actual);
      } else if (actual === ultimaActualizacion.current) {
        asignarActualizacion('fallida');
      }
      return;
    }
    if (actual === ultimaActualizacion.current) {
      asignarActualizacion('actualizada');
    }
  }

  const consulta = useInfiniteQuery({
    queryKey: clavesVentas.porEmpacar,
    queryFn: function ({ pageParam }) {
      return listarPedidosPorEmpacar({ pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  const paginas = consulta.data?.pages ?? [];
  const pedidos = paginas.flatMap(function (pagina) {
    return pagina.pedidos;
  });
  const seleccionado =
    numeroSeleccionado === null
      ? null
      : (pedidos.find(function (pedido) {
          return pedido.numero === numeroSeleccionado;
        }) ?? null);
  const buscandoSeleccionado =
    numeroSeleccionado !== null &&
    seleccionado === null &&
    consulta.hasNextPage &&
    !consulta.isFetchNextPageError;
  const { fetchNextPage, isFetchingNextPage } = consulta;

  useEffect(
    function () {
      if (buscandoSeleccionado && !isFetchingNextPage) {
        void fetchNextPage();
      }
    },
    [buscandoSeleccionado, isFetchingNextPage, fetchNextPage],
  );

  let cola;
  if (consulta.isPending) {
    cola = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando pedidos por empacar…
      </p>
    );
  } else if (consulta.isError && pedidos.length === 0 && actualizacion === 'fallida') {
    cola = null;
  } else if (consulta.isError && pedidos.length === 0) {
    cola = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (pedidos.length === 0) {
    cola = <EstadoVacio mensaje="No hay pedidos por empacar" />;
  } else {
    cola = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul aria-label="Pedidos por empacar" className="flex flex-col gap-3">
          {pedidos.map(function (pedido) {
            return (
              <ElementoCola
                key={pedido.numero}
                pedido={pedido}
                seleccionado={pedido.numero === numeroSeleccionado}
                alAbrir={function () {
                  abrir(pedido.numero);
                }}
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

  let detalle;
  if (seleccionado) {
    detalle = (
      <DetalleEmpaque
        key={seleccionado.numero}
        pedido={seleccionado}
        alEmpacar={alEmpacar}
        alCambiarEstadoPedido={function () {
          return alCambiarEstadoPedido(seleccionado.numero);
        }}
        alVolver={cerrar}
      />
    );
  } else if (numeroSeleccionado !== null && (consulta.isPending || buscandoSeleccionado)) {
    detalle = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Buscando el pedido #{numeroSeleccionado}…
      </p>
    );
  } else if (numeroSeleccionado !== null && !consulta.isError) {
    detalle = (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-borde bg-superficie p-4">
        <p className="text-cuerpo text-texto">
          El pedido #{numeroSeleccionado} no está en la cola de empaque.
        </p>
        <button type="button" onClick={cerrar} className={CLASES_BOTON_TEXTO}>
          Volver a la cola
        </button>
      </div>
    );
  } else if (pedidos.length > 0) {
    detalle = (
      <p className="rounded-lg border border-dashed border-borde p-8 text-center text-cuerpo text-texto-suave">
        Elige un pedido de la cola para empacarlo.
      </p>
    );
  } else {
    detalle = null;
  }

  const hayDetalleAbierto = numeroSeleccionado !== null;

  return (
    <div className="@container/empaque flex w-full flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Por empacar</h1>
      <AjustesNotificaciones
        titulo="Avisos de pedidos para empacar"
        descripcion="Activa las notificaciones para recibir un aviso en este dispositivo cuando un pedido quede listo para empacar."
      />
      {resultado && <AvisoExito mensaje={describirResultado(resultado)} />}
      {actualizacion === 'actualizando' && (
        <p role="status" className={CLASES_AVISO}>
          El pedido cambió de estado. Actualizando la lista…
        </p>
      )}
      {actualizacion === 'actualizada' && (
        <p role="status" className={CLASES_AVISO}>
          El pedido cambió de estado y la lista se actualizó
        </p>
      )}
      {actualizacion === 'fallida' && (
        <div role="alert" className={`${CLASES_AVISO} flex flex-col items-start gap-3`}>
          <p>El pedido cambió de estado, pero no se pudo actualizar la lista.</p>
          <button
            type="button"
            onClick={function () {
              void actualizarLista();
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Actualizar la lista
          </button>
        </div>
      )}
      <div className="grid items-start gap-4 @4xl/empaque:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] @4xl/empaque:gap-6">
        <section
          aria-label="Cola de empaque"
          className={`flex-col gap-3 ${hayDetalleAbierto ? 'hidden @4xl/empaque:flex' : 'flex'}`}
        >
          {cola}
        </section>
        {detalle && (
          <section
            aria-label="Pedido abierto"
            className={`min-w-0 ${hayDetalleAbierto ? 'block' : 'hidden @4xl/empaque:block'}`}
          >
            {detalle}
          </section>
        )}
      </div>
    </div>
  );
}
