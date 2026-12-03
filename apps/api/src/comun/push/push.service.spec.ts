import { ConflictException, Logger } from '@nestjs/common';
import {
  PERMISOS_ROL_PREDETERMINADO,
  type NotificacionPush,
  type RolPredeterminado,
} from '@almacenity/tipos';
import { MENSAJE_PUSH_NO_CONFIGURADO } from './mensajes-push';
import { ErrorProveedorPush, type DestinoPush } from './proveedor-push';
import type { CandidatoPush, PushRepository } from './push.repository';
import { PushService } from './push.service';

const EMPRESA = 7;

const NOTIFICACION: NotificacionPush = {
  titulo: 'Pedido nuevo',
  cuerpo: 'Llegó el pedido #7',
  url: '/pedidos/7',
  etiqueta: 'pedido-7',
};

function destino(nombre: string): DestinoPush {
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${nombre}`, p256dh: 'p', auth: 'a' };
}

type RolPrueba = RolPredeterminado | 'desarrollador';

const CLASES: Record<RolPrueba, CandidatoPush['clase']> = {
  desarrollador: 'desarrollador',
  dueno: 'dueno',
  encargada: 'empleado',
  empacador: 'empleado',
  distribuidor: 'empleado',
  cliente: 'cliente',
  empleado: 'empleado',
  administrador_tienda: 'empleado',
};

function candidato(
  id: number,
  rol: RolPrueba,
  dispositivos: string[],
  permisos: readonly string[] = rol === 'desarrollador' ? [] : PERMISOS_ROL_PREDETERMINADO[rol],
): CandidatoPush {
  return {
    id,
    clase: CLASES[rol],
    rolAsignado:
      rol === 'desarrollador'
        ? null
        : {
            permisos: permisos.map(function (permiso) {
              return { permiso };
            }),
          },
    suscripcionesPush: dispositivos.map(destino),
  };
}

describe('PushService', function () {
  const repositorio = {
    guardar: jest.fn(),
    eliminarDeUsuario: jest.fn(),
    eliminarPorEndpoints: jest.fn(),
    listarCandidatos: jest.fn(),
  };
  const proveedor = {
    clavePublica: jest.fn<string | null, []>(),
    enviar: jest.fn<Promise<void>, [DestinoPush, string]>(),
  };
  let advertencia: jest.SpyInstance;
  let servicio: PushService;

  beforeEach(function () {
    jest.resetAllMocks();
    advertencia = jest.spyOn(Logger.prototype, 'warn').mockImplementation(function () {});
    proveedor.clavePublica.mockReturnValue('clave-publica');
    proveedor.enviar.mockResolvedValue(undefined);
    repositorio.eliminarPorEndpoints.mockResolvedValue(0);
    servicio = new PushService(repositorio as unknown as PushRepository, proveedor);
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  function endpointsEnviados(): string[] {
    return proveedor.enviar.mock.calls.map(function ([destinoEnviado]) {
      return destinoEnviado.endpoint;
    });
  }

  function notificar(excluirUsuarioId: number | null = null) {
    return servicio.notificar(
      { empresaId: EMPRESA, permiso: 'pedidos.ver_todos', excluirUsuarioId },
      NOTIFICACION,
    );
  }

  describe('destinatarios', function () {
    it('envía solo a quienes tienen pedidos.ver_todos efectivo, en todos sus dispositivos', async function () {
      repositorio.listarCandidatos.mockResolvedValue([
        candidato(1, 'dueno', ['dueno-celular', 'dueno-pc']),
        candidato(2, 'encargada', ['encargada']),
        candidato(3, 'desarrollador', ['desarrollador']),
        candidato(4, 'cliente', ['cliente']),
        candidato(5, 'distribuidor', ['distribuidor']),
        candidato(6, 'empacador', ['empacador']),
      ]);

      const resultado = await notificar();

      expect(endpointsEnviados()).toEqual([
        destino('dueno-celular').endpoint,
        destino('dueno-pc').endpoint,
        destino('encargada').endpoint,
        destino('desarrollador').endpoint,
      ]);
      expect(resultado).toEqual({ enviadas: 4, expiradas: 0, fallidas: 0 });
    });

    it('respeta los permisos del rol de cada usuario', async function () {
      repositorio.listarCandidatos.mockResolvedValue([
        candidato(
          2,
          'encargada',
          ['sin-permiso'],
          PERMISOS_ROL_PREDETERMINADO.encargada.filter(function (permiso) {
            return permiso !== 'pedidos.ver_todos';
          }),
        ),
        candidato(
          5,
          'distribuidor',
          ['con-permiso'],
          [...PERMISOS_ROL_PREDETERMINADO.distribuidor, 'pedidos.ver_todos'],
        ),
        candidato(7, 'cliente', ['cliente-sin-ajustes']),
      ]);

      await notificar();

      expect(endpointsEnviados()).toEqual([destino('con-permiso').endpoint]);
    });

    it('excluye al usuario que creó el pedido', async function () {
      repositorio.listarCandidatos.mockResolvedValue([
        candidato(1, 'dueno', ['dueno']),
        candidato(2, 'encargada', ['encargada']),
      ]);

      await notificar(2);

      expect(endpointsEnviados()).toEqual([destino('dueno').endpoint]);
    });

    it('envía el título, el cuerpo y la ruta del pedido como carga JSON', async function () {
      repositorio.listarCandidatos.mockResolvedValue([candidato(1, 'dueno', ['dueno'])]);

      await notificar();

      expect(JSON.parse(proveedor.enviar.mock.calls[0][1])).toEqual(NOTIFICACION);
    });

    it('no consulta ni envía nada si el servidor no tiene claves VAPID', async function () {
      proveedor.clavePublica.mockReturnValue(null);

      const resultado = await notificar();

      expect(repositorio.listarCandidatos).not.toHaveBeenCalled();
      expect(proveedor.enviar).not.toHaveBeenCalled();
      expect(resultado).toEqual({ enviadas: 0, expiradas: 0, fallidas: 0 });
    });

    it('sin destinatarios no llama al proveedor', async function () {
      repositorio.listarCandidatos.mockResolvedValue([candidato(4, 'cliente', ['cliente'])]);

      await expect(notificar()).resolves.toEqual({ enviadas: 0, expiradas: 0, fallidas: 0 });
      expect(proveedor.enviar).not.toHaveBeenCalled();
    });
  });

  describe('expiración y fallos del proveedor', function () {
    beforeEach(function () {
      repositorio.listarCandidatos.mockResolvedValue([
        candidato(1, 'dueno', ['vigente', 'expirada-410', 'expirada-404']),
        candidato(2, 'encargada', ['caida-500', 'sin-red']),
      ]);
      proveedor.enviar.mockImplementation(function (destinoEnviado: DestinoPush) {
        const nombre = destinoEnviado.endpoint.split('/').pop();
        if (nombre === 'expirada-410') {
          return Promise.reject(new ErrorProveedorPush(410, 'Gone'));
        }
        if (nombre === 'expirada-404') {
          return Promise.reject(new ErrorProveedorPush(404, 'Not Found'));
        }
        if (nombre === 'caida-500') {
          return Promise.reject(new ErrorProveedorPush(500, 'Error'));
        }
        if (nombre === 'sin-red') {
          return Promise.reject(new Error('ECONNRESET'));
        }
        return Promise.resolve();
      });
    });

    it('elimina solo las suscripciones expiradas (404 y 410)', async function () {
      const resultado = await notificar();

      expect(repositorio.eliminarPorEndpoints).toHaveBeenCalledTimes(1);
      expect(repositorio.eliminarPorEndpoints).toHaveBeenCalledWith(
        [destino('expirada-410').endpoint, destino('expirada-404').endpoint],
        EMPRESA,
      );
      expect(repositorio.listarCandidatos).toHaveBeenCalledWith(EMPRESA);
      expect(resultado).toEqual({ enviadas: 1, expiradas: 2, fallidas: 2 });
    });

    it('un fallo del proveedor no impide los demás envíos ni lanza error', async function () {
      await expect(notificar()).resolves.toMatchObject({ fallidas: 2 });
      expect(proveedor.enviar).toHaveBeenCalledTimes(5);
      expect(advertencia).toHaveBeenCalledTimes(2);
    });

    it('sin expiradas no borra nada', async function () {
      repositorio.listarCandidatos.mockResolvedValue([candidato(2, 'encargada', ['caida-500'])]);

      await notificar();

      expect(repositorio.eliminarPorEndpoints).not.toHaveBeenCalled();
    });
  });

  describe('suscripciones', function () {
    const SUSCRIPCION = { endpoint: destino('nuevo').endpoint, p256dh: 'p', auth: 'a' };

    it('guarda la suscripción ligada al usuario autenticado', async function () {
      await servicio.guardarSuscripcion(9, SUSCRIPCION);

      expect(repositorio.guardar).toHaveBeenCalledWith(9, SUSCRIPCION);
    });

    it('rechaza guardar si el servidor no tiene claves VAPID', async function () {
      proveedor.clavePublica.mockReturnValue(null);

      await expect(servicio.guardarSuscripcion(9, SUSCRIPCION)).rejects.toThrow(
        new ConflictException(MENSAJE_PUSH_NO_CONFIGURADO),
      );
      expect(repositorio.guardar).not.toHaveBeenCalled();
    });

    it('elimina solo la suscripción del usuario autenticado', async function () {
      await servicio.eliminarSuscripcion(9, SUSCRIPCION.endpoint);

      expect(repositorio.eliminarDeUsuario).toHaveBeenCalledWith(9, SUSCRIPCION.endpoint);
    });

    it('expone solo la clave pública', function () {
      expect(servicio.obtenerConfiguracion()).toEqual({ clavePublica: 'clave-publica' });
    });
  });
});
