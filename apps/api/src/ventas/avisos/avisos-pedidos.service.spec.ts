import { Logger } from '@nestjs/common';
import {
  ejecutarConContexto,
  fijarSesionEnContexto,
  MENSAJE_EMPRESA_EXIGIDA,
} from '../../comun/contexto/contexto-peticion';
import type { PushService } from '../../comun/push/push.service';
import { EventosPedidos, type CambioPedidos } from '../../comun/tiempo-real/eventos-pedidos';
import {
  AvisosPedidosService,
  notificacionListoParaEmpacar,
  notificacionPedidoNuevo,
} from './avisos-pedidos.service';

const EMPRESA = 3;

function enEmpresa<T>(operacion: () => T): T {
  return ejecutarConContexto(function () {
    fijarSesionEnContexto(1, EMPRESA);
    return operacion();
  });
}

describe('AvisosPedidosService', function () {
  const push = { notificar: jest.fn() };
  let eventos: EventosPedidos;
  let recibidos: CambioPedidos[];
  let avisos: AvisosPedidosService;
  let registroError: jest.SpyInstance;

  beforeEach(function () {
    push.notificar.mockReset();
    eventos = new EventosPedidos();
    recibidos = [];
    eventos.cambios().subscribe(function (cambio) {
      recibidos.push(cambio);
    });
    avisos = new AvisosPedidosService(eventos, push as unknown as PushService);
    registroError = jest.spyOn(Logger.prototype, 'error').mockImplementation(function () {});
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  it('la notificación dice que llegó un pedido nuevo con solo su número', function () {
    expect(notificacionPedidoNuevo(57)).toEqual({
      titulo: 'Pedido nuevo',
      cuerpo: 'Llegó el pedido #57',
      url: '/pedidos/57',
      etiqueta: 'pedido-57',
    });
  });

  it('al crear un pedido publica el cambio y notifica a pedidos.ver_todos sin incluir al creador', function () {
    push.notificar.mockResolvedValue({ enviadas: 1, expiradas: 0, fallidas: 0 });

    enEmpresa(function () {
      return avisos.pedidoCreado({ numero: 57, creadoPorId: 4 });
    });

    expect(recibidos).toEqual([{ empresaId: EMPRESA, creadoPorId: 4 }]);
    expect(push.notificar).toHaveBeenCalledWith(
      { empresaId: EMPRESA, permiso: 'pedidos.ver_todos', excluirUsuarioId: 4 },
      notificacionPedidoNuevo(57),
    );
  });

  it('no espera al proveedor push', function () {
    push.notificar.mockReturnValue(new Promise(function () {}));

    expect(
      enEmpresa(function () {
        return avisos.pedidoCreado({ numero: 1, creadoPorId: 4 });
      }),
    ).toBeUndefined();
    expect(recibidos).toHaveLength(1);
  });

  it('un fallo del envío se registra y no se propaga', async function () {
    push.notificar.mockRejectedValue(new Error('base caída'));

    expect(function () {
      enEmpresa(function () {
        return avisos.pedidoCreado({ numero: 2, creadoPorId: 4 });
      });
    }).not.toThrow();
    await new Promise(setImmediate);

    expect(registroError).toHaveBeenCalledWith(
      'No se pudieron enviar las notificaciones del pedido #2',
      expect.any(String),
    );
  });

  it('sin empresa en el contexto no publica ni notifica', function () {
    expect(function () {
      avisos.pedidoCreado({ numero: 1, creadoPorId: 4 });
    }).toThrow(MENSAJE_EMPRESA_EXIGIDA);
    expect(recibidos).toEqual([]);
    expect(push.notificar).not.toHaveBeenCalled();
  });

  it('un cambio de estado solo publica el evento, sin push', function () {
    enEmpresa(function () {
      return avisos.pedidoCambiado({ creadoPorId: 8 });
    });

    expect(recibidos).toEqual([{ empresaId: EMPRESA, creadoPorId: 8 }]);
    expect(push.notificar).not.toHaveBeenCalled();
  });

  describe('pedido listo para empacar', function () {
    it('la notificación lleva el número y la bandeja de empaque, sin datos del cliente', function () {
      const notificacion = notificacionListoParaEmpacar(57);

      expect(notificacion).toEqual({
        titulo: 'Pedido #57 listo para empacar',
        cuerpo: 'Ya está facturado. Ábrelo en la bandeja de empaque.',
        url: '/empaque',
        etiqueta: 'empaque-57',
      });
    });

    it('publica el cambio y notifica a empaque.gestionar sin excluir a nadie', function () {
      push.notificar.mockResolvedValue({ enviadas: 1, expiradas: 0, fallidas: 0 });

      enEmpresa(function () {
        return avisos.pedidoListoParaEmpacar({ numero: 57, creadoPorId: 4 });
      });

      expect(recibidos).toEqual([{ empresaId: EMPRESA, creadoPorId: 4 }]);
      expect(push.notificar).toHaveBeenCalledTimes(1);
      expect(push.notificar).toHaveBeenCalledWith(
        { empresaId: EMPRESA, permiso: 'empaque.gestionar', excluirUsuarioId: null },
        notificacionListoParaEmpacar(57),
      );
    });

    it('un fallo del envío se registra y no se propaga', async function () {
      push.notificar.mockRejectedValue(new Error('sin red'));

      expect(function () {
        enEmpresa(function () {
          return avisos.pedidoListoParaEmpacar({ numero: 8, creadoPorId: 4 });
        });
      }).not.toThrow();
      await new Promise(setImmediate);

      expect(registroError).toHaveBeenCalledWith(
        'No se pudieron enviar las notificaciones del pedido #8',
        expect.any(String),
      );
    });
  });
});
