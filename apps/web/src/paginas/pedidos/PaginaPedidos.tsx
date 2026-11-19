import {
  ESTADOS_PEDIDO,
  type EstadoPedido,
  type FiltroPedidosEmpleado,
  type ResumenPedidoEmpleado,
} from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Clock, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { clavesVentas, listarPedidosEmpleado } from '../../api/ventas';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { AjustesNotificaciones } from '../../notificaciones/AjustesNotificaciones';
import { ESTADOS_PEDIDO_INTERNOS, esEstadoPedido } from '../../pedidos/estados';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { PARAMETRO_ESTADO, rutaPedido } from './navegacion';
import { SelectorClientePedido } from './SelectorClientePedido';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PARAMETRO_DESDE = 'desde';
const PARAMETRO_HASTA = 'hasta';
const PARAMETRO_CLIENTE = 'clienteId';
const PATRON_ID = /^[1-9]\d*$/;
const MAXIMO_ID = 2147483647;
const MENSAJE_RANGO_INVALIDO = 'La fecha desde no puede ser posterior a la fecha hasta';
const PEDIDOS_POR_PAGINA = 20;
const CLASES_TARJETA =
  'flex min-h-12 items-center gap-3 rounded-lg border p-4 hover:border-borde-interactivo';
const CLASES_FILTRO =
  'min-h-12 shrink-0 rounded-full border-[1.5px] px-4 text-cuerpo-pequeno whitespace-nowrap';
const CLASES_FILTRO_ACTIVO = `${CLASES_FILTRO} border-primario-hover bg-primario-suave font-semibold text-on-primario-suave`;
const CLASES_FILTRO_INACTIVO = `${CLASES_FILTRO} border-borde-interactivo bg-superficie font-medium text-texto`;

function leerFecha(valor: string | null): string | undefined {
  if (!valor || !PATRON_FECHA.test(valor)) {
    return undefined;
  }
  const instante = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(instante.getTime()) && instante.toISOString().startsWith(valor)
    ? valor
    : undefined;
}

function leerClienteId(valor: string | null): number | undefined {
  if (!valor || !PATRON_ID.test(valor)) {
    return undefined;
  }
  const id = Number(valor);
  return id <= MAXIMO_ID ? id : undefined;
}

function mismoFiltro(a: FiltroPedidosEmpleado, b: FiltroPedidosEmpleado): boolean {
  return (
    a.estado === b.estado &&
    a.clienteId === b.clienteId &&
    a.desde === b.desde &&
    a.hasta === b.hasta
  );
}

function mensajeVacio(filtro: FiltroPedidosEmpleado): string {
  if (!filtro.estado && filtro.clienteId === undefined && !filtro.desde && !filtro.hasta) {
    return 'Aún no hay pedidos';
  }
  const estado = filtro.estado
    ? ` con estado ${ESTADOS_PEDIDO_INTERNOS[filtro.estado].etiqueta}`
    : '';
  const cliente = filtro.clienteId === undefined ? '' : ' de este cliente';
  const fechas = filtro.desde || filtro.hasta ? ' en estas fechas' : '';
  return `No hay pedidos${estado}${cliente}${fechas}`;
}

function describirTotal(total: number): string {
  return total === 1 ? '1 pedido' : `${total} pedidos`;
}

function describirCantidades(pedido: ResumenPedidoEmpleado): string {
  const unidades = pedido.unidades === 1 ? '1 unidad' : `${pedido.unidades} unidades`;
  const lineas = pedido.lineas === 1 ? '1 línea' : `${pedido.lineas} líneas`;
  return `${unidades} · ${lineas}`;
}

function TarjetaPedido({ pedido, busqueda }: { pedido: ResumenPedidoEmpleado; busqueda: string }) {
  const pendiente = pedido.estado === 'pendiente';
  return (
    <li>
      <Link
        to={rutaPedido(pedido.numero, busqueda)}
        aria-label={`Pedido #${pedido.numero}, ${ESTADOS_PEDIDO_INTERNOS[pedido.estado].etiqueta}${pendiente ? ', por revisar y facturar' : ''}, ${pedido.cliente.nombre}, ${formatearPesos(pedido.total)}`}
        data-pendiente={pendiente ? 'true' : undefined}
        className={`${CLASES_TARJETA} ${
          pendiente
            ? 'border-borde border-l-4 border-l-advertencia bg-advertencia-suave'
            : 'border-borde bg-superficie'
        }`}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-cuerpo-destacado font-semibold text-texto">
              Pedido #{pedido.numero}
            </span>
            {pendiente ? (
              <Etiqueta variante="advertencia" icono={Clock}>
                {ESTADOS_PEDIDO_INTERNOS.pendiente.etiqueta}
              </Etiqueta>
            ) : (
              <EtiquetaEstadoPedido estado={pedido.estado} interna />
            )}
          </div>
          {pendiente && (
            <span className="text-cuerpo-pequeno font-semibold text-advertencia-texto">
              Por revisar y facturar
            </span>
          )}
          <span className="truncate text-cuerpo text-texto">{pedido.cliente.nombre}</span>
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

interface PropiedadesFiltroEstado {
  estado: EstadoPedido | undefined;
  alCambiar: (estado: EstadoPedido | undefined) => void;
}

function FiltroEstado({ estado, alCambiar }: PropiedadesFiltroEstado) {
  return (
    <div
      role="group"
      aria-label="Filtrar por estado"
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
    >
      <button
        type="button"
        aria-pressed={estado === undefined}
        onClick={function () {
          alCambiar(undefined);
        }}
        className={estado === undefined ? CLASES_FILTRO_ACTIVO : CLASES_FILTRO_INACTIVO}
      >
        Todos
      </button>
      {ESTADOS_PEDIDO.map(function (opcion) {
        const seleccionado = opcion === estado;
        return (
          <button
            key={opcion}
            type="button"
            aria-pressed={seleccionado}
            onClick={function () {
              alCambiar(opcion);
            }}
            className={seleccionado ? CLASES_FILTRO_ACTIVO : CLASES_FILTRO_INACTIVO}
          >
            {ESTADOS_PEDIDO_INTERNOS[opcion].etiqueta}
          </button>
        );
      })}
    </div>
  );
}

interface PropiedadesListado {
  filtro: FiltroPedidosEmpleado;
  alVerTodos: () => void;
}

function claveFiltro(filtro: FiltroPedidosEmpleado): string {
  return [filtro.estado ?? '', filtro.clienteId ?? '', filtro.desde ?? '', filtro.hasta ?? ''].join(
    '|',
  );
}

function ListadoPedidos({ filtro, alVerTodos }: PropiedadesListado) {
  const ubicacion = useLocation();
  const clave = claveFiltro(filtro);
  const [paginacion, asignarPaginacion] = useState({ clave, pagina: 1 });
  if (paginacion.clave !== clave) {
    asignarPaginacion({ clave, pagina: 1 });
  }
  const pagina = paginacion.clave === clave ? paginacion.pagina : 1;
  const consulta = useQuery({
    queryKey: clavesVentas.listaPedidosEmpleado({
      ...filtro,
      pagina,
      porPagina: PEDIDOS_POR_PAGINA,
    }),
    queryFn: function () {
      return listarPedidosEmpleado({ ...filtro, pagina, porPagina: PEDIDOS_POR_PAGINA });
    },
    placeholderData: function (anterior, consultaAnterior) {
      const filtroAnterior = consultaAnterior?.queryKey[3] as FiltroPedidosEmpleado | undefined;
      return filtroAnterior && claveFiltro(filtroAnterior) === clave ? anterior : undefined;
    },
  });

  const clienteConsultas = useQueryClient();
  const actualizadoEn = consulta.isPlaceholderData ? 0 : consulta.dataUpdatedAt;
  useEffect(
    function () {
      if (actualizadoEn > 0) {
        void clienteConsultas.invalidateQueries({
          queryKey: clavesVentas.resumenPedidos,
          exact: true,
        });
      }
    },
    [actualizadoEn, clienteConsultas],
  );

  function cambiarPagina(siguiente: number) {
    asignarPaginacion({ clave, pagina: siguiente });
  }

  const datos = consulta.data;
  if (datos && !consulta.isPlaceholderData && pagina > Math.max(1, datos.totalPaginas)) {
    cambiarPagina(Math.max(1, datos.totalPaginas));
  }

  if (consulta.isPending) {
    return (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando pedidos…
      </p>
    );
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  if (consulta.data.total === 0) {
    const filtrado = Boolean(
      filtro.estado || filtro.clienteId !== undefined || filtro.desde || filtro.hasta,
    );
    return filtrado ? (
      <EstadoVacio
        mensaje={mensajeVacio(filtro)}
        accion={
          <button type="button" onClick={alVerTodos} className={CLASES_BOTON_SECUNDARIO}>
            Ver todos los pedidos
          </button>
        }
      />
    ) : (
      <EstadoVacio mensaje={mensajeVacio(filtro)} />
    );
  }
  return (
    <>
      <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(consulta.data.total)}</p>
      <ul aria-label="Pedidos" className="flex flex-col gap-3">
        {consulta.data.pedidos.slice(0, PEDIDOS_POR_PAGINA).map(function (pedido) {
          return <TarjetaPedido key={pedido.numero} pedido={pedido} busqueda={ubicacion.search} />;
        })}
      </ul>
      {consulta.data.totalPaginas > 1 && (
        <ControlesPaginacion
          etiqueta="Páginas de pedidos"
          pagina={Math.min(pagina, consulta.data.totalPaginas)}
          total={consulta.data.totalPaginas}
          alCambiar={cambiarPagina}
        />
      )}
    </>
  );
}

export function PaginaPedidos() {
  useTituloDocumento('Pedidos');
  const navegar = useNavigate();
  const verTodos = useTienePermiso('pedidos.ver_todos');
  const verPropios = useTienePermiso('pedidos.ver_propios');
  const clienteConsultas = useQueryClient();
  const { parametros, actualizarParametro, quitarParametros } = useFiltrosUrl();
  const valorEstado = parametros.get(PARAMETRO_ESTADO);
  const filtro: FiltroPedidosEmpleado = {
    estado: esEstadoPedido(valorEstado) ? valorEstado : undefined,
    desde: leerFecha(parametros.get(PARAMETRO_DESDE)),
    hasta: leerFecha(parametros.get(PARAMETRO_HASTA)),
    clienteId: leerClienteId(parametros.get(PARAMETRO_CLIENTE)),
  };
  const rangoInvalido =
    filtro.desde !== undefined && filtro.hasta !== undefined && filtro.desde > filtro.hasta;
  const puedeVer = verTodos || verPropios;

  function reiniciar(siguiente: FiltroPedidosEmpleado): boolean {
    if (mismoFiltro(siguiente, filtro)) {
      return false;
    }
    clienteConsultas.removeQueries({
      queryKey: clavesVentas.listaPedidosEmpleado(siguiente),
    });
    return true;
  }

  function cambiarEstado(nuevo: EstadoPedido | undefined) {
    if (reiniciar({ ...filtro, estado: nuevo })) {
      actualizarParametro(PARAMETRO_ESTADO, nuevo ?? '');
    }
  }

  function cambiarFecha(parametro: typeof PARAMETRO_DESDE | typeof PARAMETRO_HASTA, valor: string) {
    const fecha = leerFecha(valor);
    reiniciar({ ...filtro, [parametro]: fecha });
    actualizarParametro(parametro, fecha ?? '');
  }

  function cambiarCliente(id: number | undefined) {
    if (reiniciar({ ...filtro, clienteId: id })) {
      actualizarParametro(PARAMETRO_CLIENTE, id === undefined ? '' : String(id));
    }
  }

  function limpiarFiltros() {
    reiniciar({});
    quitarParametros([PARAMETRO_ESTADO, PARAMETRO_CLIENTE, PARAMETRO_DESDE, PARAMETRO_HASTA]);
  }

  function irAPedido(numeroPedido: number) {
    navegar(rutaPedido(numeroPedido));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">Pedidos</h1>
        <Link to="/pedidos/nuevo" className={CLASES_BOTON_PRINCIPAL}>
          <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
          Nuevo pedido
        </Link>
      </div>
      {verTodos && <AjustesNotificaciones />}
      <SelectorClientePedido
        clienteId={puedeVer ? filtro.clienteId : undefined}
        alCambiar={cambiarCliente}
        alIrAPedido={irAPedido}
        permiteClientes={puedeVer}
      />
      {puedeVer && (
        <>
          <FiltroEstado estado={filtro.estado} alCambiar={cambiarEstado} />
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="pedidos-desde" className={CLASES_ETIQUETA}>
                Desde
              </label>
              <input
                id="pedidos-desde"
                type="date"
                value={filtro.desde ?? ''}
                aria-invalid={rangoInvalido ? true : undefined}
                aria-describedby={rangoInvalido ? 'pedidos-rango-error' : undefined}
                onChange={function (evento) {
                  cambiarFecha(PARAMETRO_DESDE, evento.target.value);
                }}
                className={CLASES_CONTROL}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="pedidos-hasta" className={CLASES_ETIQUETA}>
                Hasta
              </label>
              <input
                id="pedidos-hasta"
                type="date"
                value={filtro.hasta ?? ''}
                aria-invalid={rangoInvalido ? true : undefined}
                aria-describedby={rangoInvalido ? 'pedidos-rango-error' : undefined}
                onChange={function (evento) {
                  cambiarFecha(PARAMETRO_HASTA, evento.target.value);
                }}
                className={CLASES_CONTROL}
              />
            </div>
            {rangoInvalido && (
              <p
                id="pedidos-rango-error"
                role="alert"
                className="col-span-2 text-cuerpo-pequeno text-error-texto"
              >
                {MENSAJE_RANGO_INVALIDO}
              </p>
            )}
          </div>
          {!rangoInvalido && <ListadoPedidos filtro={filtro} alVerTodos={limpiarFiltros} />}
        </>
      )}
    </div>
  );
}
