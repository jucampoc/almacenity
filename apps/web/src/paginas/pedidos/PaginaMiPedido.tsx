import type {
  CuotaFacturaConEstado,
  DetallePedidoCliente,
  EstadoPedido,
  FacturaPedidoCliente,
  FormaPago,
  PlanCuotasConEstado,
} from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Calendar, CircleX, PackageX, Pencil, ShoppingCart } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { cancelarMiPedido, clavesVentas, editarMiPedido, obtenerMiPedido } from '../../api/ventas';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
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
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas';
import { useGestionPedido } from '../../pedidos/useGestionPedido';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { AvisoGestionPedido } from '../../componentes/pedidos/AvisoGestionPedido';
import { ConfirmarCancelacion } from '../../componentes/pedidos/ConfirmarCancelacion';
import { FormularioEdicionPedido } from '../../componentes/pedidos/FormularioEdicionPedido';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { ESTADOS_CUOTA_ETIQUETA } from '../facturas/estados';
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
          <dd className="text-texto">#{factura.numero}</dd>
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

function proximaCuota(cuotas: CuotaFacturaConEstado[]): CuotaFacturaConEstado | null {
  return (
    cuotas.find(function (cuota) {
      return cuota.porCobrar > 0;
    }) ?? null
  );
}

function avisoSinPorPagar(cuotas: CuotaFacturaConEstado[]): string {
  const enVerificacion = cuotas.some(function (cuota) {
    return cuota.estado === 'en_verificacion';
  });
  return enVerificacion
    ? 'Tienes transferencias en verificación. El saldo se actualizará cuando se confirmen.'
    : 'No tienes cuotas pendientes por pagar.';
}

function DatoCuota({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-texto tabular-nums">{formatearPesos(valor)}</dd>
    </div>
  );
}

function CuotasDelPedido({ plan }: { plan: PlanCuotasConEstado }) {
  const proxima = proximaCuota(plan.cuotas);
  return (
    <section
      aria-labelledby="titulo-cuotas-pedido"
      className="@container flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <h2 id="titulo-cuotas-pedido" className="text-subtitulo font-semibold text-texto">
        Cuotas
      </h2>
      {proxima ? (
        <section
          aria-label="Próxima cuota"
          className="flex flex-col gap-3 rounded-md bg-primario-suave p-4 @xl:flex-row @xl:items-center @xl:justify-between"
        >
          <p className="text-cuerpo-destacado font-semibold text-texto">Próxima cuota</p>
          <dl className="grid grid-cols-1 gap-3 @md:grid-cols-3 @xl:gap-8">
            <div className="flex flex-col gap-1">
              <dt className="text-cuerpo-pequeno text-texto-suave">Cuota</dt>
              <dd className="text-cuerpo font-semibold text-texto tabular-nums">
                {proxima.numero} de {plan.numeroCuotas}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-cuerpo-pequeno text-texto-suave">Vence el</dt>
              <dd className="text-cuerpo font-semibold text-texto">
                {formatearFecha(proxima.vencimiento)}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-cuerpo-pequeno text-texto-suave">Por pagar</dt>
              <dd className="text-precio font-bold text-texto tabular-nums">
                {formatearPesos(proxima.porCobrar)}
              </dd>
            </div>
          </dl>
        </section>
      ) : (
        <p className="rounded-md bg-fondo p-4 text-cuerpo text-texto">
          {avisoSinPorPagar(plan.cuotas)}
        </p>
      )}
      <ol
        aria-label="Calendario de cuotas"
        className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3"
      >
        {plan.cuotas.map(function (cuota) {
          const esProxima = proxima !== null && cuota.numero === proxima.numero;
          const estado = ESTADOS_CUOTA_ETIQUETA[cuota.estado];
          return (
            <li
              key={cuota.numero}
              aria-label={`Cuota ${cuota.numero}`}
              aria-current={esProxima ? 'true' : undefined}
              className={`flex flex-col gap-2 rounded-md border p-3 ${esProxima ? 'border-primario bg-primario-suave' : 'border-borde'}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-cuerpo font-semibold text-texto">Cuota {cuota.numero}</span>
                <Etiqueta variante={estado.variante}>{estado.etiqueta}</Etiqueta>
              </div>
              <p className="flex items-center gap-1 text-cuerpo-pequeno text-texto-suave">
                <Calendar size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
                Vence el {formatearFecha(cuota.vencimiento)}
              </p>
              <dl className="flex flex-col gap-1 text-cuerpo-pequeno">
                <DatoCuota etiqueta="Monto" valor={cuota.monto} />
                <DatoCuota etiqueta="Pagado" valor={cuota.pagado} />
                {cuota.credito > 0 && <DatoCuota etiqueta="Crédito" valor={cuota.credito} />}
                {cuota.enVerificacion > 0 && (
                  <DatoCuota etiqueta="En verificación" valor={cuota.enVerificacion} />
                )}
                <div className="flex items-baseline justify-between gap-3 border-t border-borde pt-1">
                  <dt className="font-semibold text-texto">Por pagar</dt>
                  <dd className="font-semibold text-texto tabular-nums">
                    {formatearPesos(cuota.porCobrar)}
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ol>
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

function AvisoCancelado({ pedido }: { pedido: DetallePedidoCliente }) {
  const cancelacion = pedido.cancelacion;
  return (
    <div
      role="status"
      className="flex gap-2 rounded-md bg-error-suave px-4 py-3 text-cuerpo text-error-texto"
    >
      <CircleX size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">Este pedido fue cancelado</p>
        {cancelacion && (
          <p>
            {cancelacion.canceladoPor === 'cliente'
              ? 'Cancelado por ti'
              : 'Cancelado por la bodega'}{' '}
            el {formatearFechaHora(cancelacion.fecha)}
          </p>
        )}
        {cancelacion?.motivo && <p>Motivo: {cancelacion.motivo}</p>}
      </div>
    </div>
  );
}

function DetalleDelPedido({ pedido }: { pedido: DetallePedidoCliente }) {
  const { volverAPedir, agregando } = useVolverAPedir();
  const gestion = useGestionPedido<DetallePedidoCliente>(clavesVentas.miPedido(pedido.numero));
  const pendiente = pedido.estado === 'pendiente';
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-titulo font-bold text-texto">Pedido #{pedido.numero}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-cuerpo-pequeno text-texto-suave">
            {formatearFecha(pedido.fecha)}
          </span>
          <EtiquetaEstadoPedido estado={pedido.estado} />
        </div>
      </div>
      <AvisoGestionPedido aviso={gestion.aviso} />
      <ErroresApi error={gestion.error} />
      {pedido.estado === 'cancelado' ? (
        <AvisoCancelado pedido={pedido} />
      ) : (
        <LineaTiempo estado={pedido.estado} />
      )}
      {gestion.editando && pendiente ? (
        <FormularioEdicionPedido
          pedido={pedido}
          guardar={function (solicitud) {
            return editarMiPedido(pedido.numero, solicitud);
          }}
          alGuardar={gestion.alGuardar}
          alConflictoVersion={gestion.alConflictoVersion}
          alConflictoEstado={gestion.alConflictoEstado}
          alCerrar={gestion.cerrarEdicion}
        />
      ) : (
        <>
          <LineasDelPedido pedido={pedido} />
          <SeccionFactura factura={pedido.factura} />
          {pedido.factura && pedido.planCuotas && <CuotasDelPedido plan={pedido.planCuotas} />}
          {pendiente ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button type="button" onClick={gestion.editar} className={CLASES_BOTON_SECUNDARIO}>
                <Pencil size={TAMANO_ICONO.control} aria-hidden="true" />
                Editar pedido
              </button>
              <ConfirmarCancelacion
                motivoObligatorio={false}
                alConfirmar={function (motivo) {
                  return gestion.cancelar(function () {
                    return cancelarMiPedido(pedido.numero, {
                      ...(motivo ? { motivo } : {}),
                      versionEsperada: pedido.version,
                    });
                  });
                }}
              />
            </div>
          ) : (
            <p className="text-cuerpo-pequeno text-texto-suave">
              Este pedido ya no se puede modificar.
            </p>
          )}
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
      )}
    </>
  );
}

export function PaginaMiPedido() {
  const { numero } = useParams();
  const ubicacion = useLocation();
  const numeroPedido = Number(numero);
  useTituloDocumento(`Pedido #${numero ?? ''}`);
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
