import { Heading } from '@astryxdesign/core/Heading';
import { ESTADOS_PEDIDO, type ResumenPedidoCliente } from '@almacenity/tipos';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { BotonFiltro } from '../../componentes/BotonFiltro';
import { Boton } from '../../componentes/formulario/Boton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesVentas, listarMisPedidos } from '../../api/ventas';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { ESTADOS_PEDIDO_CLIENTE, esEstadoPedido } from '../../pedidos/estados';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { PARAMETRO_ESTADO, rutaMiPedido, type EstadoDesdeMisPedidos } from './navegacion';

function describirCantidades(pedido: ResumenPedidoCliente): string {
  const unidades = pedido.unidades === 1 ? '1 unidad' : `${pedido.unidades} unidades`;
  const productos = pedido.lineas === 1 ? '1 producto' : `${pedido.lineas} productos`;
  return `${unidades} · ${productos}`;
}

interface PropiedadesTarjeta {
  pedido: ResumenPedidoCliente;
  estado: EstadoDesdeMisPedidos;
}

function TarjetaPedido({ pedido, estado }: PropiedadesTarjeta) {
  return (
    <li>
      <Link
        to={rutaMiPedido(pedido.numero)}
        state={estado}
        aria-label={`Pedido #${pedido.numero}, ${ESTADOS_PEDIDO_CLIENTE[pedido.estado].etiqueta}, ${formatearPesos(pedido.total)}`}
        className="flex min-h-control items-center gap-3 rounded-lg border border-borde bg-superficie p-4 hover:border-borde-interactivo"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-cuerpo-destacado font-semibold text-texto">
              Pedido #{pedido.numero}
            </span>
            <EtiquetaEstadoPedido estado={pedido.estado} />
          </div>
          <span className="text-cuerpo-pequeno text-texto-suave">
            {formatearFecha(pedido.fecha)}
          </span>
          <span className="text-cuerpo-pequeno text-texto-suave">
            {describirCantidades(pedido)}
          </span>
        </div>
        <span className="text-precio font-bold text-texto tabular-nums">
          {formatearPesos(pedido.total)}
        </span>
        <ChevronRight
          size={TAMANO_ICONO.control}
          className="shrink-0 text-texto-suave"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

export function PaginaMisPedidos() {
  useTituloDocumento('Mis pedidos');
  const ubicacion = useLocation();
  const { parametros, actualizarParametro } = useFiltrosUrl();
  const valorEstado = parametros.get(PARAMETRO_ESTADO);
  const estado = esEstadoPedido(valorEstado) ? valorEstado : undefined;
  const estadoDesdeLista: EstadoDesdeMisPedidos = { busquedaMisPedidos: ubicacion.search };

  const consulta = useInfiniteQuery({
    queryKey: clavesVentas.listaMisPedidos({ estado }),
    queryFn: function ({ pageParam }) {
      return listarMisPedidos({ estado, pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  const pedidos = (consulta.data?.pages ?? []).flatMap(function (pagina) {
    return pagina.pedidos;
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando tus pedidos…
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
  } else if (pedidos.length === 0) {
    contenido = estado ? (
      <EstadoVacio
        mensaje="No tienes pedidos en este estado"
        accion={
          <Boton
            onClick={function () {
              actualizarParametro(PARAMETRO_ESTADO, '');
            }}
            variante="secundario"
          >
            Ver todos mis pedidos
          </Boton>
        }
      />
    ) : (
      <EstadoVacio
        mensaje="Aún no tienes pedidos"
        accion={
          <EnlaceBoton to="/catalogo" variante="principal">
            Ver el catálogo
          </EnlaceBoton>
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Pedidos" className="flex flex-col gap-3">
          {pedidos.map(function (pedido) {
            return <TarjetaPedido key={pedido.numero} pedido={pedido} estado={estadoDesdeLista} />;
          })}
        </ul>
        {consulta.hasNextPage && (
          <Boton
            disabled={consulta.isFetchingNextPage}
            onClick={function () {
              void consulta.fetchNextPage();
            }}
            variante="secundario"
            className="self-center"
          >
            {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
          </Boton>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Heading level={1}>Mis pedidos</Heading>
      <div
        role="group"
        aria-label="Filtrar por estado"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        <BotonFiltro
          etiqueta="Todos"
          seleccionado={estado === undefined}
          alElegir={function () {
            actualizarParametro(PARAMETRO_ESTADO, '');
          }}
        />
        {ESTADOS_PEDIDO.map(function (opcion) {
          const seleccionado = opcion === estado;
          return (
            <BotonFiltro
              key={opcion}
              etiqueta={ESTADOS_PEDIDO_CLIENTE[opcion].etiqueta}
              seleccionado={seleccionado}
              alElegir={function () {
                actualizarParametro(PARAMETRO_ESTADO, opcion);
              }}
            />
          );
        })}
      </div>
      {contenido}
    </div>
  );
}
