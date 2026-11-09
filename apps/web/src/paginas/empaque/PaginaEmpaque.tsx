import type {
  LineaPedidoPorEmpacar,
  PaginaPedidosPorEmpacar,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { ErrorApi } from '../../api/cliente';
import { clavesVentas, empacarPedido, listarPedidosPorEmpacar } from '../../api/ventas';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const ESTADO_CONFLICTO = 409;

function describirTotal(total: number): string {
  return total === 1 ? '1 pedido por empacar' : `${total} pedidos por empacar`;
}

function retirarDeLaCola(clienteConsultas: QueryClient, numero: number) {
  clienteConsultas.setQueryData<InfiniteData<PaginaPedidosPorEmpacar>>(
    clavesVentas.porEmpacar,
    function (anterior) {
      if (!anterior) {
        return anterior;
      }
      return {
        ...anterior,
        pages: anterior.pages.map(function (pagina) {
          return {
            ...pagina,
            total: pagina.total - 1,
            pedidos: pagina.pedidos.filter(function (pedido) {
              return pedido.numero !== numero;
            }),
          };
        }),
      };
    },
  );
}

function LineaPedido({ linea }: { linea: LineaPedidoPorEmpacar }) {
  const codigos = linea.codigoVariante ? `${linea.codigo} · ${linea.codigoVariante}` : linea.codigo;
  return (
    <li className="flex gap-3 py-3">
      <span className="min-w-12 shrink-0 text-cuerpo-destacado font-bold text-texto tabular-nums">
        {linea.cantidad} ×
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold break-words text-texto">{linea.nombre}</span>
        {linea.variante && (
          <span className="text-cuerpo-pequeno break-words text-texto">{linea.variante}</span>
        )}
        <span className="text-cuerpo-pequeno break-words text-texto-suave">{codigos}</span>
        <span
          className={`flex items-center gap-1 text-cuerpo-pequeno ${
            linea.ubicacion ? 'text-texto' : 'text-advertencia-texto'
          }`}
        >
          <MapPin size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
          {linea.ubicacion
            ? `${linea.ubicacion.cuarto} · ${linea.ubicacion.caja}`
            : 'Sin ubicación'}
        </span>
      </div>
    </li>
  );
}

interface PropiedadesTarjetaPedido {
  pedido: PedidoPorEmpacar;
  alCambiarAviso: (aviso: string | null) => void;
}

function TarjetaPedido({ pedido, alCambiarAviso }: PropiedadesTarjetaPedido) {
  const clienteConsultas = useQueryClient();

  async function actualizarCola() {
    await clienteConsultas.cancelQueries({ queryKey: clavesVentas.porEmpacar });
    retirarDeLaCola(clienteConsultas, pedido.numero);
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.porEmpacar });
  }

  const mutacion = useMutation({
    mutationFn: function () {
      return empacarPedido(pedido.numero);
    },
    onMutate: function () {
      alCambiarAviso(null);
    },
    onSuccess: actualizarCola,
    onError: async function (error) {
      if (error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO) {
        await actualizarCola();
        alCambiarAviso(`El pedido #${pedido.numero} cambió de estado y la lista se actualizó.`);
      }
    },
  });

  let textoBoton = 'Marcar como empacado';
  if (mutacion.isPending) {
    textoBoton = 'Marcando…';
  } else if (mutacion.isError) {
    textoBoton = 'Reintentar';
  }

  return (
    <li
      aria-label={`Pedido #${pedido.numero}`}
      className="flex flex-col gap-2 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-cuerpo-destacado font-semibold text-texto">Pedido #{pedido.numero}</h2>
        <span className="text-cuerpo-pequeno text-texto-suave">{formatearFecha(pedido.fecha)}</span>
      </div>
      <p className="break-words text-texto">{pedido.cliente.nombre}</p>
      {pedido.nota && (
        <p className="rounded-md bg-advertencia-suave p-3 text-cuerpo-pequeno break-words text-advertencia-texto">
          <span className="font-semibold">Indicaciones: </span>
          {pedido.nota}
        </p>
      )}
      <ul
        aria-label={`Productos del pedido #${pedido.numero}`}
        className="divide-y divide-borde border-t border-borde"
      >
        {pedido.lineas.map(function (linea) {
          return <LineaPedido key={linea.varianteId} linea={linea} />;
        })}
      </ul>
      <ErroresApi error={mutacion.error} />
      <button
        type="button"
        disabled={mutacion.isPending}
        onClick={function () {
          mutacion.mutate();
        }}
        className={`${CLASES_BOTON_PRINCIPAL} w-full sm:w-auto sm:self-end`}
      >
        {textoBoton}
      </button>
    </li>
  );
}

export function PaginaEmpaque() {
  useTituloDocumento('Por empacar');
  const [aviso, asignarAviso] = useState<string | null>(null);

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

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando pedidos por empacar…
      </p>
    );
  } else if (consulta.isError && pedidos.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (pedidos.length === 0) {
    contenido = <EstadoVacio mensaje="No hay pedidos por empacar" />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul aria-label="Pedidos por empacar" className="flex flex-col gap-3">
          {pedidos.map(function (pedido) {
            return (
              <TarjetaPedido key={pedido.numero} pedido={pedido} alCambiarAviso={asignarAviso} />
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
      <h1 className="text-titulo font-bold text-texto">Por empacar</h1>
      {aviso && (
        <p
          role="status"
          className="rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto"
        >
          {aviso}
        </p>
      )}
      {contenido}
    </div>
  );
}
