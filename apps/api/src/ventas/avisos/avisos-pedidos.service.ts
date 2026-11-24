import { Injectable, Logger } from '@nestjs/common';
import {
  PERMISO_AVISOS_EMPAQUE,
  PERMISO_AVISOS_PEDIDOS,
  type NotificacionPush,
  type Permiso,
} from '@almacenity/tipos';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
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

export function notificacionListoParaEmpacar(numero: number): NotificacionPush {
  return {
    titulo: `Pedido #${numero} listo para empacar`,
    cuerpo: 'Ya está facturado. Ábrelo en la bandeja de empaque.',
    url: '/empaque',
    etiqueta: `empaque-${numero}`,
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
    this.enviar(
      PERMISO_AVISOS_PEDIDOS,
      pedido.creadoPorId,
      notificacionPedidoNuevo(pedido.numero),
      pedido.numero,
    );
  }

  pedidoListoParaEmpacar(pedido: PedidoAvisado): void {
    this.pedidoCambiado(pedido);
    this.enviar(
      PERMISO_AVISOS_EMPAQUE,
      null,
      notificacionListoParaEmpacar(pedido.numero),
      pedido.numero,
    );
  }

  private enviar(
    permiso: Permiso,
    excluirUsuarioId: number | null,
    notificacion: NotificacionPush,
    numero: number,
  ): void {
    const registro = this.registro;
    const empresaId = empresaExigida();
    this.push.notificar({ empresaId, permiso, excluirUsuarioId }, notificacion).catch(function (
      error: unknown,
    ) {
      registro.error(
        `No se pudieron enviar las notificaciones del pedido #${numero}`,
        error instanceof Error ? error.stack : String(error),
      );
    });
  }

  pedidoCambiado(pedido: Pick<PedidoAvisado, 'creadoPorId'>): void {
    this.eventos.publicar({ empresaId: empresaExigida(), creadoPorId: pedido.creadoPorId });
  }
}
