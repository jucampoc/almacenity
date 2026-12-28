import { Heading } from '@astryxdesign/core/Heading';
import {
  ESTADOS_DEVOLUCION,
  type EstadoDevolucion,
  type ResumenDevolucion,
} from '@almacenity/tipos';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { BotonFiltro } from '../../componentes/BotonFiltro';
import { Boton } from '../../componentes/formulario/Boton';
import { clavesVentas, listarDevoluciones } from '../../api/ventas';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { rutaPedido } from '../pedidos/navegacion';
import { describirProducto, describirUnidades, ESTADOS_DEVOLUCION_ETIQUETA } from './formato';
import { rutaDevolucion } from './navegacion';
import { RegistrarDevolucionBandeja } from './RegistrarDevolucionBandeja';

const PARAMETRO_ESTADO = 'estado';

const FILTROS: { valor: EstadoDevolucion | undefined; etiqueta: string; vacio: string }[] = [
  { valor: undefined, etiqueta: 'Todas', vacio: 'No hay devoluciones' },
  { valor: 'pendiente', etiqueta: 'Pendientes', vacio: 'No hay devoluciones pendientes' },
  { valor: 'aprobada', etiqueta: 'Aprobadas', vacio: 'No hay devoluciones aprobadas' },
  { valor: 'rechazada', etiqueta: 'Rechazadas', vacio: 'No hay devoluciones rechazadas' },
];

function leerEstado(valor: string | null): EstadoDevolucion | undefined {
  return ESTADOS_DEVOLUCION.find(function (estado) {
    return estado === valor;
  });
}

function describirTotal(total: number): string {
  return total === 1 ? '1 devolución' : `${total} devoluciones`;
}

function describirFotos(fotos: number): string {
  if (fotos === 0) {
    return 'Sin fotos';
  }
  return fotos === 1 ? '1 foto' : `${fotos} fotos`;
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-cuerpo-pequeno text-texto-suave">{etiqueta}</dt>
      <dd className="break-words text-cuerpo text-texto">{children}</dd>
    </div>
  );
}

interface PropiedadesTarjeta {
  devolucion: ResumenDevolucion;
  enlazarPedido: boolean;
  busqueda: string;
}

function TarjetaDevolucion({ devolucion, enlazarPedido, busqueda }: PropiedadesTarjeta) {
  const estado = ESTADOS_DEVOLUCION_ETIQUETA[devolucion.estado];
  const pedido = `Pedido #${devolucion.pedido.numero}`;
  return (
    <li
      aria-label={`Devolución #${devolucion.id}`}
      className="relative flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 transition-colors hover:border-borde-interactivo focus-within:border-borde-interactivo"
    >
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Heading level={2} className="text-subtitulo font-semibold">
              <Link
                to={rutaDevolucion(devolucion.id, busqueda)}
                aria-label={`Ver devolución #${devolucion.id}`}
                className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-foco"
              >
                Devolución #{devolucion.id}
              </Link>
            </Heading>
            <Etiqueta variante={estado.variante}>{estado.etiqueta}</Etiqueta>
          </div>
          <p className="break-words text-cuerpo-destacado font-medium text-texto">
            {describirProducto(devolucion.linea)}
          </p>
        </div>
        <ChevronRight
          size={TAMANO_ICONO.control}
          className="mt-1 shrink-0 text-texto-suave"
          aria-hidden="true"
        />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Dato etiqueta="Fecha">{formatearFecha(devolucion.fecha)}</Dato>
        <Dato etiqueta="Pedido">
          {enlazarPedido ? (
            <EnlaceTexto
              to={rutaPedido(devolucion.pedido.numero)}
              subrayado
              className="relative z-10 min-h-control font-medium"
            >
              {pedido}
            </EnlaceTexto>
          ) : (
            pedido
          )}
        </Dato>
        <Dato etiqueta="Cliente">{devolucion.cliente.nombre}</Dato>
        <Dato etiqueta="Devuelve">
          {`${describirUnidades(devolucion.cantidad)} de ${devolucion.linea.cantidadPedida}`}
        </Dato>
        <Dato etiqueta="Crédito">{formatearPesos(devolucion.montoCredito)}</Dato>
        <Dato etiqueta="Fotos">{describirFotos(devolucion.fotos)}</Dato>
      </dl>
      <div className="flex flex-col gap-0.5">
        <span className="text-cuerpo-pequeno text-texto-suave">Motivo</span>
        <p className="break-words whitespace-pre-line text-cuerpo text-texto">
          {devolucion.motivo}
        </p>
      </div>
      {devolucion.resolucion && (
        <p className="border-t border-borde pt-3 text-cuerpo-pequeno text-texto-suave">
          {`${estado.etiqueta} por ${devolucion.resolucion.usuario.nombre} el ${formatearFechaHora(
            devolucion.resolucion.fecha,
          )}`}
        </p>
      )}
    </li>
  );
}

export function PaginaDevoluciones() {
  useTituloDocumento('Devoluciones');
  const ubicacion = useLocation();
  const clienteConsultas = useQueryClient();
  const enlazarPedido = useTienePermiso('pedidos.ver_todos');
  const [registrando, asignarRegistrando] = useState(false);
  const { parametros, actualizarParametro } = useFiltrosUrl();
  const estado = leerEstado(parametros.get(PARAMETRO_ESTADO));
  const filtroActivo =
    FILTROS.find(function (filtro) {
      return filtro.valor === estado;
    }) ?? FILTROS[0];

  const consulta = useInfiniteQuery({
    queryKey: clavesVentas.listaDevoluciones({ estado }),
    queryFn: function ({ pageParam }) {
      return listarDevoluciones({ estado, pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  function cambiarEstado(nuevo: EstadoDevolucion | undefined) {
    if (nuevo === estado) {
      return;
    }
    clienteConsultas.removeQueries({
      queryKey: clavesVentas.listaDevoluciones({ estado: nuevo }),
      exact: true,
    });
    actualizarParametro(PARAMETRO_ESTADO, nuevo ?? '');
  }

  const paginas = consulta.data?.pages ?? [];
  const devoluciones = paginas.flatMap(function (pagina) {
    return pagina.devoluciones;
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando devoluciones…
      </p>
    );
  } else if (consulta.isError && devoluciones.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (devoluciones.length === 0) {
    contenido = <EstadoVacio mensaje={filtroActivo.vacio} />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul aria-label="Devoluciones" className="flex flex-col gap-3">
          {devoluciones.map(function (devolucion) {
            return (
              <TarjetaDevolucion
                key={devolucion.id}
                devolucion={devolucion}
                enlazarPedido={enlazarPedido}
                busqueda={ubicacion.search}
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
          )
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={1}>Devoluciones</Heading>
        <Boton
          aria-expanded={registrando}
          onClick={function () {
            asignarRegistrando(!registrando);
          }}
          variante={registrando ? 'secundario' : 'principal'}
        >
          {registrando ? (
            <X size={TAMANO_ICONO.control} aria-hidden="true" />
          ) : (
            <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
          )}
          {registrando ? 'Cerrar registro' : 'Registrar devolución'}
        </Boton>
      </div>
      {registrando && <RegistrarDevolucionBandeja />}
      <div
        role="group"
        aria-label="Filtrar por estado"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {FILTROS.map(function (filtro) {
          const seleccionado = filtro === filtroActivo;
          return (
            <BotonFiltro
              key={filtro.etiqueta}
              etiqueta={filtro.etiqueta}
              seleccionado={seleccionado}
              alElegir={function () {
                cambiarEstado(filtro.valor);
              }}
            />
          );
        })}
      </div>
      {contenido}
    </div>
  );
}
