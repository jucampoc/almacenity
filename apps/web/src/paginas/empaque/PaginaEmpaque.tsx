import type {
  LineaPedidoPorEmpacar,
  LineaPendienteEmpaque,
  PaginaPedidosPorEmpacar,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import {
  isCancelledError,
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { useRef, useState } from 'react';
import { ErrorApi, lineasDeError } from '../../api/cliente';
import {
  clavesVentas,
  empacarPedido,
  listarPedidosPorEmpacar,
  marcarLineaEmpaque,
} from '../../api/ventas';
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
import { AjustesNotificaciones } from '../../notificaciones/AjustesNotificaciones';

const ESTADO_CONFLICTO = 409;
const CLASES_AVISO = 'rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto';

type ActualizacionTrasConflicto = 'actualizando' | 'actualizada' | 'fallida';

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

function clavesMarcado(numero: number) {
  return ['empaque', 'linea', numero] as const;
}

function describirAvance(empacadas: number, total: number): string {
  return total === 1
    ? `${empacadas} de 1 producto empacado`
    : `${empacadas} de ${total} productos empacados`;
}

function actualizarLineaEnCola(
  clienteConsultas: QueryClient,
  numero: number,
  varianteId: number,
  empacada: boolean,
) {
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
            pedidos: pagina.pedidos.map(function (pedido) {
              if (pedido.numero !== numero) {
                return pedido;
              }
              return {
                ...pedido,
                lineas: pedido.lineas.map(function (linea) {
                  return linea.varianteId === varianteId ? { ...linea, empacada } : linea;
                }),
              };
            }),
          };
        }),
      };
    },
  );
}

function esLineaPendiente(valor: unknown): valor is LineaPendienteEmpaque {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    typeof (valor as LineaPendienteEmpaque).varianteId === 'number' &&
    typeof (valor as LineaPendienteEmpaque).nombre === 'string'
  );
}

interface PropiedadesLineaPedido {
  numero: number;
  linea: LineaPedidoPorEmpacar;
  bloqueada: boolean;
  alDetectarConflicto: () => Promise<void>;
}

function LineaPedido({ numero, linea, bloqueada, alDetectarConflicto }: PropiedadesLineaPedido) {
  const clienteConsultas = useQueryClient();
  const codigos = linea.codigoVariante ? `${linea.codigo} · ${linea.codigoVariante}` : linea.codigo;
  const idCasilla = `empaque-${numero}-${linea.varianteId}`;

  const mutacion = useMutation({
    mutationKey: clavesMarcado(numero),
    mutationFn: function (empacada: boolean) {
      return marcarLineaEmpaque(numero, linea.varianteId, empacada);
    },
    onSuccess: async function (_pedido, empacada) {
      await clienteConsultas.cancelQueries({ queryKey: clavesVentas.porEmpacar });
      actualizarLineaEnCola(clienteConsultas, numero, linea.varianteId, empacada);
    },
    onError: async function (error) {
      if (error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO) {
        await clienteConsultas.cancelQueries({ queryKey: clavesVentas.porEmpacar });
        retirarDeLaCola(clienteConsultas, numero);
        await alDetectarConflicto();
      }
    },
  });

  const marcada = mutacion.isPending ? mutacion.variables : linea.empacada;

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex gap-3">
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
        <label
          htmlFor={idCasilla}
          className="flex min-h-12 shrink-0 cursor-pointer items-center gap-2 self-start text-cuerpo text-texto"
        >
          <input
            id={idCasilla}
            type="checkbox"
            aria-label={`Empacado: ${linea.nombre}${linea.variante ? ` (${linea.variante})` : ''}`}
            checked={marcada}
            disabled={bloqueada || mutacion.isPending}
            onChange={function (evento) {
              mutacion.mutate(evento.target.checked);
            }}
            className="h-5 w-5 rounded-sm border-borde-interactivo"
          />
          Empacado
        </label>
      </div>
      <ErroresApi error={mutacion.error} />
    </li>
  );
}

interface PropiedadesTarjetaPedido {
  pedido: PedidoPorEmpacar;
  alIniciarEmpaque: () => void;
  alDetectarConflicto: () => Promise<void>;
}

function TarjetaPedido({
  pedido,
  alIniciarEmpaque,
  alDetectarConflicto,
}: PropiedadesTarjetaPedido) {
  const clienteConsultas = useQueryClient();

  async function retirar() {
    await clienteConsultas.cancelQueries({ queryKey: clavesVentas.porEmpacar });
    retirarDeLaCola(clienteConsultas, pedido.numero);
  }

  const mutacion = useMutation({
    mutationFn: function () {
      return empacarPedido(pedido.numero);
    },
    onMutate: alIniciarEmpaque,
    onSuccess: async function () {
      await retirar();
      void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.porEmpacar });
    },
    onError: async function (error) {
      if (!(error instanceof ErrorApi) || error.estado !== ESTADO_CONFLICTO) {
        return;
      }
      if (lineasDeError(error, ESTADO_CONFLICTO, esLineaPendiente).length > 0) {
        await clienteConsultas.invalidateQueries({ queryKey: clavesVentas.porEmpacar });
        return;
      }
      await retirar();
      await alDetectarConflicto();
    },
  });

  const lineasMarcando = useIsMutating({ mutationKey: clavesMarcado(pedido.numero) });
  const empacadas = pedido.lineas.filter(function (linea) {
    return linea.empacada;
  }).length;
  const completo = empacadas === pedido.lineas.length;
  const idAvance = `avance-empaque-${pedido.numero}`;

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
          return (
            <LineaPedido
              key={linea.varianteId}
              numero={pedido.numero}
              linea={linea}
              bloqueada={mutacion.isPending}
              alDetectarConflicto={alDetectarConflicto}
            />
          );
        })}
      </ul>
      <p
        id={idAvance}
        className={`text-cuerpo-pequeno ${completo ? 'text-exito-texto' : 'text-texto-suave'}`}
      >
        {describirAvance(empacadas, pedido.lineas.length)}
      </p>
      <ErroresApi error={mutacion.error} />
      <button
        type="button"
        aria-describedby={idAvance}
        disabled={mutacion.isPending || !completo || lineasMarcando > 0}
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
  const clienteConsultas = useQueryClient();
  const [actualizacion, asignarActualizacion] = useState<ActualizacionTrasConflicto | null>(null);
  const ultimaActualizacion = useRef(0);

  function iniciarEmpaque() {
    ultimaActualizacion.current += 1;
    asignarActualizacion(null);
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

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando pedidos por empacar…
      </p>
    );
  } else if (consulta.isError && pedidos.length === 0 && actualizacion === 'fallida') {
    contenido = null;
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
              <TarjetaPedido
                key={pedido.numero}
                pedido={pedido}
                alIniciarEmpaque={iniciarEmpaque}
                alDetectarConflicto={actualizarLista}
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
      <h1 className="text-titulo font-bold text-texto">Por empacar</h1>
      <AjustesNotificaciones
        titulo="Avisos de pedidos para empacar"
        descripcion="Activa las notificaciones para recibir un aviso en este dispositivo cuando un pedido quede listo para empacar."
      />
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
      {contenido}
    </div>
  );
}
