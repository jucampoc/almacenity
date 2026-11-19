import { Injectable, Logger } from '@nestjs/common';
import { PERMISO_AVISOS_PEDIDOS, type NotificacionPush } from '@almacenity/tipos';
import { PushService } from '../../comun/push/push.service';
import { EventosPedidos } from '../../comun/tiempo-real/eventos-pedidos';

export interface PedidoAvisado {
  numero: number;
  creadoPorId: number;
}

export function notificacionPedidoNuevo(numero: number): NotificacionPush {
  return {
    titulo: 'Pedido nuevo',
    cuerpo: `Llegó el pedido #${numero}`,
    url: `/pedidos/${numero}`,
    etiqueta: `pedido-${numero}`,
  };
}

@Injectable()
export class AvisosPedidosService {
  private readonly registro = new Logger(AvisosPedidosService.name);

  constructor(
    private readonly eventos: EventosPedidos,
    private readonly push: PushService,
  ) {}

  pedidoCreado(pedido: PedidoAvisado): void {
    this.pedidoCambiado(pedido);
    const registro = this.registro;
    this.push
      .notificar(
        { permiso: PERMISO_AVISOS_PEDIDOS, excluirUsuarioId: pedido.creadoPorId },
        notificacionPedidoNuevo(pedido.numero),
      )
      .catch(function (error: unknown) {
        registro.error(
          `No se pudieron enviar las notificaciones del pedido #${pedido.numero}`,
          error instanceof Error ? error.stack : String(error),
        );
      });
  }

  pedidoCambiado(pedido: Pick<PedidoAvisado, 'creadoPorId'>): void {
    this.eventos.publicar({ creadoPorId: pedido.creadoPorId });
  }
}
