import type { DetallePedidoEmpleado, FacturaEmpleado } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowLeft, CircleAlert, CircleX, PackageX, Pencil, type LucideIcon } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import {
  cancelarPedido,
  clavesVentas,
  editarPedido,
  invalidarListasVentas,
  obtenerPedido,
} from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { nombreLineaCarrito } from '../../carrito/lineas';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { AvisoGestionPedido } from '../../componentes/pedidos/AvisoGestionPedido';
import { ConfirmarCancelacion } from '../../componentes/pedidos/ConfirmarCancelacion';
import { DatosCliente } from '../../componentes/pedidos/DatosCliente';
import { FormularioEdicionPedido } from '../../componentes/pedidos/FormularioEdicionPedido';
import { useGestionPedido } from '../../pedidos/useGestionPedido';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { rutaFactura } from '../facturas/navegacion';
import { EmisionFactura } from './EmisionFactura';
import { RUTA_PEDIDOS, rutaListadoPedidos } from './navegacion';
import { RegistroDevolucion } from './RegistroDevolucion';

const ESTADO_SIN_PERMISO = 403;
const ESTADO_NO_ENCONTRADO = 404;
const CLASES_ENLACE_VOLVER =
  'inline-flex min-h-12 items-center gap-2 self-start rounded-sm px-2 -ml-2 text-boton text-texto-primario hover:underline';

interface PropiedadesLineas {
  pedido: DetallePedidoEmpleado;
  registrarDevoluciones: boolean;
}

function Lineas({ pedido, registrarDevoluciones }: PropiedadesLineas) {
  return (
    <section
      aria-label="Productos del pedido"
      className="flex flex-col rounded-lg border border-borde bg-superficie px-4 py-1"
    >
      <ul className="divide-y divide-borde">
        {pedido.lineas.map(function (linea) {
          const nombre = nombreLineaCarrito(linea);
          return (
            <li key={linea.varianteId} aria-label={nombre} className="flex flex-col gap-3 py-3">
              <div className="flex gap-3">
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
              </div>
              {registrarDevoluciones && (
                <RegistroDevolucion numeroPedido={pedido.numero} linea={linea} />
              )}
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

function Cancelacion({ pedido }: { pedido: DetallePedidoEmpleado }) {
  const cancelacion = pedido.cancelacion;
  if (!cancelacion) {
    return null;
  }
  return (
    <section
      aria-label="Cancelación"
      className="flex gap-2 rounded-md bg-error-suave px-4 py-3 text-cuerpo text-error-texto"
    >
      <CircleX size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">Cancelación</p>
        <p>
          {cancelacion.canceladoPor ? `Por ${cancelacion.canceladoPor.nombre} el ` : 'El '}
          {formatearFechaHora(cancelacion.fecha)}
        </p>
        {cancelacion.motivo && <p>Motivo: {cancelacion.motivo}</p>}
      </div>
    </section>
  );
}

function FichaPedido({ pedido }: { pedido: DetallePedidoEmpleado }) {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const gestion = useGestionPedido<DetallePedidoEmpleado>(clavesVentas.pedido(pedido.numero));
  const puedeEmitir = useTienePermiso('facturas.emitir');
  const puedeVerFacturas = useTienePermiso('facturas.ver');
  const puedeRegistrarDevoluciones = useTienePermiso('devoluciones.gestionar');
  const [facturaEmitida, asignarFacturaEmitida] = useState<number | null>(null);
  const pendiente = pedido.estado === 'pendiente';

  function alEmitir(factura: FacturaEmpleado) {
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.pedido(pedido.numero) });
    void invalidarListasVentas(clienteConsultas);
    if (puedeVerFacturas) {
      navegar(rutaFactura(factura.numero));
    } else {
      asignarFacturaEmitida(factura.numero);
    }
  }
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-titulo font-bold text-texto">Pedido #{pedido.numero}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-cuerpo-pequeno text-texto-suave">
            {formatearFecha(pedido.fecha)}
          </span>
          <EtiquetaEstadoPedido estado={pedido.estado} interna />
        </div>
        <span className="text-cuerpo-pequeno text-texto-suave">
          Creado por {pedido.creadoPor.nombre}
        </span>
      </div>
      {facturaEmitida !== null && <AvisoExito mensaje={`Factura #${facturaEmitida} emitida`} />}
      <AvisoGestionPedido aviso={gestion.aviso} />
      <ErroresApi error={gestion.error} />
      <section
        aria-label="Cliente"
        className="flex rounded-lg border border-borde bg-superficie p-4"
      >
        <DatosCliente cliente={pedido.cliente} />
      </section>
      <Cancelacion pedido={pedido} />
      {gestion.editando && pendiente ? (
        <FormularioEdicionPedido
          pedido={pedido}
          guardar={function (solicitud) {
            return editarPedido(pedido.numero, solicitud);
          }}
          alGuardar={gestion.alGuardar}
          alConflictoVersion={gestion.alConflictoVersion}
          alConflictoEstado={gestion.alConflictoEstado}
          alCerrar={gestion.cerrarEdicion}
        />
      ) : (
        <>
          <Lineas
            pedido={pedido}
            registrarDevoluciones={pedido.estado === 'entregado' && puedeRegistrarDevoluciones}
          />
          {pendiente && puedeEmitir && (
            <EmisionFactura
              pedido={pedido}
              alEmitir={alEmitir}
              alConflictoVersion={gestion.alConflictoVersion}
              alConflictoEstado={gestion.alConflictoEstado}
            />
          )}
          {pendiente ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button type="button" onClick={gestion.editar} className={CLASES_BOTON_SECUNDARIO}>
                <Pencil size={TAMANO_ICONO.control} aria-hidden="true" />
                Editar pedido
              </button>
              <ConfirmarCancelacion
                motivoObligatorio
                alConfirmar={function (motivo) {
                  return gestion.cancelar(function () {
                    return cancelarPedido(pedido.numero, {
                      motivo,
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
        </>
      )}
    </>
  );
}

function SinAcceso({ mensaje, icono: Icono }: { mensaje: string; icono: LucideIcon }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <Icono size={TAMANO_ICONO.vacio} className="text-texto-suave" aria-hidden="true" />
      <h1 className="text-subtitulo font-semibold text-texto">{mensaje}</h1>
      <Link to={RUTA_PEDIDOS} className={CLASES_BOTON_PRINCIPAL}>
        Ir a pedidos
      </Link>
    </div>
  );
}

export function PaginaPedido() {
  const { numero } = useParams();
  const ubicacion = useLocation();
  const numeroPedido = Number(numero);
  useTituloDocumento(`Pedido #${numero ?? ''}`);

  const consulta = useQuery({
    queryKey: clavesVentas.pedido(numeroPedido),
    queryFn: function () {
      return obtenerPedido(numeroPedido);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando el pedido…
      </p>
    );
  } else if (consulta.isError && consulta.error instanceof ErrorApi) {
    if (consulta.error.estado === ESTADO_SIN_PERMISO) {
      contenido = (
        <SinAcceso mensaje="Este pedido lo creó otro distribuidor." icono={CircleAlert} />
      );
    } else if (consulta.error.estado === ESTADO_NO_ENCONTRADO) {
      contenido = <SinAcceso mensaje="No encontramos este pedido" icono={PackageX} />;
    }
  }
  if (!contenido && consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (!contenido && consulta.data) {
    contenido = <FichaPedido pedido={consulta.data} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Link to={rutaListadoPedidos(ubicacion.search)} className={CLASES_ENLACE_VOLVER}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a pedidos
      </Link>
      {contenido}
    </div>
  );
}
