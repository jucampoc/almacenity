import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { FacturaAnulada, SolicitudAnularFactura } from '@almacenity/tipos';
import { ReservasService } from '../../inventario/reservas/reservas.service';
import { AvisosPedidosService } from '../avisos/avisos-pedidos.service';
import { VentasRepository, type PedidoGestion } from '../ventas.repository';
import { aDetalleFacturaInterna } from './facturas.mapeo';
import { FacturasRepository, type FacturaDetallada } from './facturas.repository';
import { MENSAJE_FACTURA_INEXISTENTE } from './facturas.service';

export const MENSAJE_FACTURA_PEDIDO_AVANZADO =
  'No se puede anular la factura: el pedido ya fue empacado o despachado';
export const MENSAJE_FACTURA_NO_ANULABLE = 'Solo se puede anular la factura de un pedido facturado';

export function mensajeFacturaConPagos(numero: number, pagos: number): string {
  const registrados = pagos === 1 ? '1 pago registrado' : `${pagos} pagos registrados`;
  return `No se puede anular la factura #${numero} porque tiene ${registrados}. La anulación de facturas con pagos aún no está disponible.`;
}

const ESTADOS_AVANZADOS = ['empacado', 'en_reparto', 'entregado'];

@Injectable()
export class AnulacionFacturasService {
  constructor(
    private readonly repositorio: FacturasRepository,
    private readonly pedidos: VentasRepository,
    private readonly reservas: ReservasService,
    private readonly avisos: AvisosPedidosService,
  ) {}

  async anularFactura(
    numero: number,
    solicitud: SolicitudAnularFactura,
    usuarioId: number,
  ): Promise<FacturaAnulada> {
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    const reservas = this.reservas;
    let cancelado: number | null = null;
    const detalle = await pedidos.enTransaccion(async function (tx) {
      const factura = await repositorio.buscarParaAnular(tx, numero);
      if (!factura) {
        throw new NotFoundException(MENSAJE_FACTURA_INEXISTENTE);
      }
      const bloqueado = await pedidos.bloquearPedido(tx, factura.pedido.numero);
      await repositorio.bloquearFactura(tx, factura.id);
      const actual = await repositorio.buscarParaAnular(tx, numero);
      if (!bloqueado || !actual) {
        throw new NotFoundException(MENSAJE_FACTURA_INEXISTENTE);
      }
      if (actual.estado !== 'anulada') {
        if (ESTADOS_AVANZADOS.includes(bloqueado.estado)) {
          throw new ConflictException(MENSAJE_FACTURA_PEDIDO_AVANZADO);
        }
        if (bloqueado.estado !== 'facturado') {
          throw new ConflictException(MENSAJE_FACTURA_NO_ANULABLE);
        }
        const pagos = await repositorio.contarPagos(tx, actual.id);
        if (pagos > 0) {
          throw new ConflictException(mensajeFacturaConPagos(numero, pagos));
        }
        const pedido = (await pedidos.buscarPedidoGestion(
          { id: bloqueado.id },
          tx,
        )) as PedidoGestion;
        await reservas.liberar(tx, pedido.detalles);
        await pedidos.cancelarPedido(tx, bloqueado.id, {
          motivo: solicitud.motivo,
          canceladoPorId: usuarioId,
          fecha: new Date(),
        });
        await repositorio.marcarAnulada(tx, actual.id);
        await repositorio.abrirExcepciones(tx, actual.id, usuarioId, new Date());
        cancelado = bloqueado.creadoPorId;
      }
      return {
        ...aDetalleFacturaInterna(
          (await repositorio.buscarDetalle(numero, tx)) as FacturaDetallada,
          new Date(),
        ),
        excepcionesAbiertas: await repositorio.contarExcepcionesAbiertas(tx, actual.id),
      };
    });
    if (cancelado !== null) {
      this.avisos.pedidoCambiado({ creadoPorId: cancelado });
    }
    return detalle;
  }
}
