import type { PedidoEmpacado, PedidoPorEmpacar } from '@almacenity/tipos';
import {
  isCancelledError,
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { clavesVentas, listarPedidosPorEmpacar, obtenerPedidoPorEmpacar } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CLASES_BOTON_SECUNDARIO, CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import {
  contarEmpacadas,
  describirAvance,
  POR_PAGINA_EMPAQUE,
  retirarDeLaCola,
} from './colaEmpaque';
import { DetalleEmpaque } from './DetalleEmpaque';

const PARAMETRO_PEDIDO = 'pedido';
const PARAMETRO_PAGINA = 'pagina';
const ESTADO_NO_ENCONTRADO = 404;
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
  const pagina = leerNumero(parametros.get(PARAMETRO_PAGINA)) ?? 1;
  const parametrosActuales = useRef(parametros);

  useEffect(
    function () {
      parametrosActuales.current = parametros;
    },
    [parametros],
  );

  const cambiarParametros = useCallback(
    function (cambios: Record<string, string | null>, reemplazar = false) {
      const siguientes = new URLSearchParams(parametrosActuales.current);
      for (const [clave, valor] of Object.entries(cambios)) {
        if (valor === null) {
          siguientes.delete(clave);
        } else {
          siguientes.set(clave, valor);
        }
      }
      parametrosActuales.current = siguientes;
      asignarParametros(siguientes, { replace: reemplazar });
    },
    [asignarParametros],
  );

  function abrir(numero: number) {
    ultimaActualizacion.current += 1;
    asignarActualizacion(null);
    asignarResultado(null);
    cambiarParametros({ [PARAMETRO_PEDIDO]: String(numero) });
  }

  function cerrar() {
    cambiarParametros({ [PARAMETRO_PEDIDO]: null }, true);
  }

  function irAPagina(siguiente: number) {
    cambiarParametros({ [PARAMETRO_PAGINA]: siguiente > 1 ? String(siguiente) : null });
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
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.colasEmpaque });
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
        { queryKey: clavesVentas.colasEmpaque },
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

  const consulta = useQuery({
    queryKey: clavesVentas.colaEmpaque(pagina),
    queryFn: function () {
      return listarPedidosPorEmpacar({ pagina, porPagina: POR_PAGINA_EMPAQUE });
    },
    placeholderData: keepPreviousData,
  });

  const consultaPedido = useQuery({
    queryKey: clavesVentas.pedidoPorEmpacar(numeroSeleccionado ?? 0),
    queryFn: function () {
      return obtenerPedidoPorEmpacar(numeroSeleccionado ?? 0);
    },
    enabled: numeroSeleccionado !== null,
    retry: function (intentos, error) {
      return !(error instanceof ErrorApi && error.estado === ESTADO_NO_ENCONTRADO) && intentos < 3;
    },
  });

  const datos = consulta.data;
  const totalPaginas = datos?.totalPaginas ?? 0;
  const paginaFuera =
    datos !== undefined && !consulta.isPlaceholderData && pagina > Math.max(totalPaginas, 1);

  useEffect(
    function () {
      if (paginaFuera) {
        cambiarParametros(
          { [PARAMETRO_PAGINA]: totalPaginas > 1 ? String(totalPaginas) : null },
          true,
        );
      }
    },
    [paginaFuera, totalPaginas, cambiarParametros],
  );

  const pedidos = (datos?.pedidos ?? []).slice(0, POR_PAGINA_EMPAQUE);
  const hayDetalleAbierto = numeroSeleccionado !== null;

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
  } else if (pedidos.length === 0 && (paginaFuera || consulta.isPlaceholderData)) {
    cola = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando pedidos por empacar…
      </p>
    );
  } else if (pedidos.length === 0) {
    cola = <EstadoVacio mensaje="No hay pedidos por empacar" />;
  } else {
    cola = (
      <>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-cuerpo-pequeno text-texto-suave">
            {describirTotal(datos?.total ?? 0)}
          </p>
          {!hayDetalleAbierto && (
            <p className="text-cuerpo-pequeno text-texto-suave">
              Elige un pedido de la cola para empacarlo.
            </p>
          )}
        </div>
        {consulta.isError && actualizacion !== 'fallida' && (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.refetch();
            }}
          />
        )}
        <ul
          aria-label="Pedidos por empacar"
          aria-busy={consulta.isFetching}
          className={`grid gap-3 ${
            hayDetalleAbierto
              ? ''
              : '@xl/cola:grid-cols-2 @4xl/cola:grid-cols-3 @7xl/cola:grid-cols-4'
          }`}
        >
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
        {totalPaginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de la cola de empaque"
            pagina={Math.min(pagina, totalPaginas)}
            total={totalPaginas}
            alCambiar={irAPagina}
          />
        )}
      </>
    );
  }

  let detalle = null;
  if (numeroSeleccionado !== null) {
    if (consultaPedido.data) {
      const seleccionado = consultaPedido.data;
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
    } else if (
      consultaPedido.error instanceof ErrorApi &&
      consultaPedido.error.estado === ESTADO_NO_ENCONTRADO
    ) {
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
    } else if (consultaPedido.isError) {
      detalle = (
        <div className="flex flex-col items-start gap-3">
          <MensajeError
            error={consultaPedido.error}
            alReintentar={function () {
              void consultaPedido.refetch();
            }}
          />
          <button type="button" onClick={cerrar} className={CLASES_BOTON_TEXTO}>
            Volver a la cola
          </button>
        </div>
      );
    } else {
      detalle = (
        <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
          Buscando el pedido #{numeroSeleccionado}…
        </p>
      );
    }
  }

  return (
    <div className="@container/empaque flex w-full min-w-0 flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Por empacar</h1>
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
      <div
        className={`grid min-w-0 items-start gap-4 @4xl/empaque:gap-6 ${
          hayDetalleAbierto
            ? '@4xl/empaque:grid-cols-[minmax(17rem,2fr)_minmax(0,3fr)] @7xl/empaque:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'
            : ''
        }`}
      >
        <section
          aria-label="Cola de empaque"
          className={`@container/cola min-w-0 flex-col gap-3 ${
            hayDetalleAbierto ? 'hidden @4xl/empaque:flex' : 'flex'
          }`}
        >
          {cola}
        </section>
        {detalle && (
          <section aria-label="Pedido abierto" className="min-w-0">
            {detalle}
          </section>
        )}
      </div>
    </div>
  );
}
