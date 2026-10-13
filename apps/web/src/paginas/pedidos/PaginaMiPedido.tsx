import type {
  DetallePedidoCliente,
  EstadoPedido,
  FacturaPedidoCliente,
  FormaPago,
} from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Calendar, CircleX, PackageX, ShoppingCart } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { clavesVentas, obtenerMiPedido } from '../../api/ventas';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { nombreLineaCarrito } from '../../carrito/lineas';
import {
  ESTADOS_PEDIDO_CLIENTE,
  PASOS_PEDIDO,
  estadoDelPaso,
  type EstadoPaso,
} from '../../pedidos/estados';
import { useVolverAPedir } from '../../pedidos/useVolverAPedir';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { RUTA_MIS_PEDIDOS, leerBusquedaMisPedidos } from './navegacion';

const ESTADO_NO_ENCONTRADO = 404;
const CLASES_ENLACE_VOLVER =
  'inline-flex min-h-12 items-center gap-2 self-start rounded-sm px-2 -ml-2 text-boton text-texto-primario hover:underline';

const FORMAS_PAGO: Record<FormaPago, string> = {
  contado: 'Contado',
  financiado: 'Financiado',
};

const TEXTO_PASO: Record<EstadoPaso, string> = {
  completado: 'completado',
  actual: 'estado actual',
  pendiente: 'pendiente',
};

const CLASES_ICONO_PASO: Record<EstadoPaso, string> = {
  completado: 'border-exito bg-exito-suave text-exito-texto',
  actual: 'border-primario bg-primario text-on-primario',
  pendiente: 'border-borde-interactivo bg-superficie text-texto-suave',
};

const CLASES_TEXTO_PASO: Record<EstadoPaso, string> = {
  completado: 'text-texto',
  actual: 'font-semibold text-texto',
  pendiente: 'text-texto-suave',
};

function LineaTiempo({ estado }: { estado: EstadoPedido }) {
  return (
    <ol aria-label="Seguimiento del pedido" className="flex flex-col gap-3">
      {PASOS_PEDIDO.map(function (paso) {
        const situacion = estadoDelPaso(paso, estado);
        const datos = ESTADOS_PEDIDO_CLIENTE[paso];
        const Icono = datos.icono;
        return (
          <li
            key={paso}
            aria-current={situacion === 'actual' ? 'step' : undefined}
            className="flex items-center gap-3"
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[1.5px] ${CLASES_ICONO_PASO[situacion]}`}
            >
              <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
            </span>
            <span className={`text-cuerpo ${CLASES_TEXTO_PASO[situacion]}`}>
              {datos.etiqueta}
              <span className="sr-only"> ({TEXTO_PASO[situacion]})</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function SeccionFactura({ factura }: { factura: FacturaPedidoCliente | null }) {
  return (
    <section
      aria-label="Factura"
      className="flex flex-col gap-2 rounded-lg border border-borde bg-superficie p-4"
    >
      <h2 className="text-subtitulo font-semibold text-texto">Factura</h2>
      {factura ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-cuerpo">
          <dt className="text-texto-suave">Número</dt>
          <dd className="text-texto">N.º {factura.numero}</dd>
          <dt className="text-texto-suave">Forma de pago</dt>
          <dd className="text-texto">{FORMAS_PAGO[factura.formaPago]}</dd>
          {factura.fechaVencimiento && (
            <>
              <dt className="text-texto-suave">Vence</dt>
              <dd className="flex items-center gap-1 text-texto">
                <Calendar size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
                {formatearFecha(factura.fechaVencimiento)}
              </dd>
            </>
          )}
          <dt className="text-texto-suave">Saldo</dt>
          <dd className="font-semibold text-texto tabular-nums">{formatearPesos(factura.saldo)}</dd>
        </dl>
      ) : (
        <p className="text-cuerpo text-texto-suave">
          La factura aparecerá cuando la bodega confirme tu pedido.
        </p>
      )}
    </section>
  );
}

function LineasDelPedido({ pedido }: { pedido: DetallePedidoCliente }) {
  return (
    <section
      aria-label="Productos del pedido"
      className="flex flex-col rounded-lg border border-borde bg-superficie px-4 py-1"
    >
      <ul className="divide-y divide-borde">
        {pedido.lineas.map(function (linea) {
          const nombre = nombreLineaCarrito(linea);
          return (
            <li key={linea.varianteId} aria-label={nombre} className="flex gap-3 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium text-texto">{linea.nombre}</span>
                {linea.variante && (
                  <span className="text-cuerpo-pequeno text-texto">{linea.variante}</span>
                )}
                <span className="text-cuerpo-pequeno text-texto-suave">{linea.codigo}</span>
                <span className="text-cuerpo-pequeno text-texto-suave">
                  {linea.cantidad} × {formatearPesos(linea.precioUnitario)}
                </span>
              </div>
              <span className="font-semibold text-texto tabular-nums">
                {formatearPesos(linea.subtotal)}
              </span>
            </li>
          );
        })}
      </ul>
      {pedido.nota && (
        <div className="flex flex-col gap-1 border-t border-borde py-3">
          <span className="text-cuerpo-pequeno font-semibold text-texto">
            Indicaciones para la bodega
          </span>
          <p className="whitespace-pre-line text-cuerpo text-texto">{pedido.nota}</p>
        </div>
      )}
      <div className="flex items-center justify-between border-t border-borde py-3">
        <span className="text-texto">Total</span>
        <span className="text-precio font-bold text-texto tabular-nums">
          {formatearPesos(pedido.total)}
        </span>
      </div>
    </section>
  );
}

function DetalleDelPedido({ pedido }: { pedido: DetallePedidoCliente }) {
  const { volverAPedir, agregando } = useVolverAPedir();
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-titulo font-bold text-texto">Pedido N.º {pedido.numero}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-cuerpo-pequeno text-texto-suave">
            {formatearFecha(pedido.fecha)}
          </span>
          <EtiquetaEstadoPedido estado={pedido.estado} />
        </div>
      </div>
      {pedido.estado === 'cancelado' ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md bg-error-suave px-4 py-3 text-cuerpo text-error-texto"
        >
          <CircleX size={TAMANO_ICONO.control} className="shrink-0" aria-hidden="true" />
          Este pedido fue cancelado
        </p>
      ) : (
        <LineaTiempo estado={pedido.estado} />
      )}
      <LineasDelPedido pedido={pedido} />
      <SeccionFactura factura={pedido.factura} />
      <button
        type="button"
        disabled={agregando}
        onClick={function () {
          void volverAPedir(pedido);
        }}
        className={CLASES_BOTON_PRINCIPAL}
      >
        <ShoppingCart size={TAMANO_ICONO.control} aria-hidden="true" />
        {agregando ? 'Agregando…' : 'Volver a pedir'}
      </button>
    </>
  );
}

export function PaginaMiPedido() {
  const { numero } = useParams();
  const ubicacion = useLocation();
  const numeroPedido = Number(numero);
  useTituloDocumento(`Pedido N.º ${numero ?? ''}`);
  const rutaVolver = `${RUTA_MIS_PEDIDOS}${leerBusquedaMisPedidos(ubicacion.state)}`;

  const consulta = useQuery({
    queryKey: clavesVentas.miPedido(numeroPedido),
    queryFn: function () {
      return obtenerMiPedido(numeroPedido);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando el pedido…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === ESTADO_NO_ENCONTRADO
  ) {
    contenido = (
      <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
        <PackageX size={TAMANO_ICONO.vacio} className="text-texto-suave" aria-hidden="true" />
        <h1 className="text-subtitulo font-semibold text-texto">No encontramos este pedido</h1>
        <Link to={RUTA_MIS_PEDIDOS} className={CLASES_BOTON_PRINCIPAL}>
          Ir a mis pedidos
        </Link>
      </div>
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
  } else {
    contenido = <DetalleDelPedido pedido={consulta.data} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Link to={rutaVolver} className={CLASES_ENLACE_VOLVER}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a mis pedidos
      </Link>
      {contenido}
    </div>
  );
}
