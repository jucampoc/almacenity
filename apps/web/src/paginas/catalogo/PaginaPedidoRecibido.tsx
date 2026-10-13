import type { PedidoCliente } from '@almacenity/tipos';
import { CircleCheck } from 'lucide-react';
import { Link, useParams } from 'react-router';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { nombreLineaCarrito } from '../../carrito/lineas';
import { leerPedidoRecibido } from '../../pedidos/pedidoRecibido';
import { rutaMiPedido } from '../pedidos/navegacion';
import { formatearPesos } from '../../utilidades/formato';
import { useEstadoNavegacion } from '../../utilidades/useEstadoNavegacion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

function DetallePedido({ pedido }: { pedido: PedidoCliente }) {
  return (
    <section
      aria-label="Detalle del pedido"
      className="flex flex-col rounded-lg border border-borde bg-superficie px-4 py-1"
    >
      <ul aria-label="Productos del pedido" className="divide-y divide-borde">
        {pedido.lineas.map(function (linea) {
          const nombre = nombreLineaCarrito(linea);
          return (
            <li key={linea.varianteId} aria-label={nombre} className="flex gap-3 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium text-texto">{linea.nombre}</span>
                {linea.variante && (
                  <span className="text-cuerpo-pequeno text-texto">{linea.variante}</span>
                )}
                <span className="text-cuerpo-pequeno text-texto-suave">
                  {linea.cantidad} × {formatearPesos(linea.precioUnitario)}
                </span>
              </div>
              <span className="font-semibold text-texto">{formatearPesos(linea.subtotal)}</span>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between border-t border-borde py-3">
        <span className="text-texto">Total</span>
        <span className="text-subtitulo font-bold text-texto">{formatearPesos(pedido.total)}</span>
      </div>
      {pedido.nota && (
        <div className="flex flex-col gap-1 border-t border-borde py-3">
          <span className="text-cuerpo-pequeno font-semibold text-texto">
            Indicaciones para la bodega
          </span>
          <p className="whitespace-pre-line text-cuerpo text-texto">{pedido.nota}</p>
        </div>
      )}
    </section>
  );
}

export function PaginaPedidoRecibido() {
  const { numero } = useParams();
  const pedido = useEstadoNavegacion(leerPedidoRecibido);
  useTituloDocumento(`Pedido N.º ${numero ?? ''}`);
  const coincide = pedido !== null && String(pedido.numero) === numero;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-3 rounded-lg border border-borde bg-superficie p-6 text-center">
        <CircleCheck size={TAMANO_ICONO.vacio} className="text-exito" aria-hidden="true" />
        <h1 className="text-titulo font-bold text-texto">Pedido N.º {numero} recibido</h1>
        <p className="text-texto-suave">La bodega revisará tu pedido y te confirmará la factura.</p>
      </div>
      {coincide && <DetallePedido pedido={pedido} />}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Link to="/catalogo" className={`${CLASES_BOTON_PRINCIPAL} text-center`}>
          Seguir comprando
        </Link>
        <Link
          to={rutaMiPedido(Number(numero))}
          className={`${CLASES_BOTON_SECUNDARIO} text-center`}
        >
          Ver mis pedidos
        </Link>
      </div>
    </div>
  );
}
