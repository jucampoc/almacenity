import type { MessageEvent } from '@nestjs/common';
import type { Permiso } from '@almacenity/tipos';
import type { Subscription } from 'rxjs';
import type { SeguridadService } from '../../seguridad/seguridad.service';
import type { SesionesCuentaService } from '../../seguridad/sesiones/sesiones-cuenta.service';
import type { SesionDeCuenta, UsuarioAutenticado } from '../tipos/solicitud-autenticada';
import { EventosPedidos } from './eventos-pedidos';
import { INTERVALO_LATIDO_MS, TiempoRealService } from './tiempo-real.service';

function usuario(sub: number, permisos: Permiso[]): UsuarioAutenticado {
  return {
    sub,
    nombre: `Usuario ${sub}`,
    empresaId: 1,
    clase: 'empleado',
    rolAsignado: null,
    permisos,
  };
}

function sesionDe(quien: UsuarioAutenticado): SesionDeCuenta {
  return {
    id: 30 + quien.sub,
    empresaId: quien.empresaId,
    usuarioId: quien.sub,
    codigoEmpresa: 'bodega',
    seguro: true,
    venceEn: new Date('2027-01-01T00:00:00Z'),
  };
}

const ENCARGADA = usuario(2, ['pedidos.ver_todos']);
const DISTRIBUIDOR = usuario(3, ['pedidos.ver_propios']);

describe('TiempoRealService', function () {
  const seguridad = { obtenerUsuarioVigente: jest.fn() };
  const sesiones = { sigueAbierta: jest.fn() };
  let eventos: EventosPedidos;
  let servicio: TiempoRealService;
  let suscripcion: Subscription | null;

  beforeEach(function () {
    jest.useFakeTimers();
    seguridad.obtenerUsuarioVigente.mockReset();
    sesiones.sigueAbierta.mockReset();
    sesiones.sigueAbierta.mockResolvedValue({ mfaVerificado: false });
    eventos = new EventosPedidos();
    servicio = new TiempoRealService(
      eventos,
      seguridad as unknown as SeguridadService,
      sesiones as unknown as SesionesCuentaService,
    );
    suscripcion = null;
  });

  afterEach(function () {
    suscripcion?.unsubscribe();
    jest.useRealTimers();
  });

  function escuchar(quien: UsuarioAutenticado) {
    const tipos: string[] = [];
    const estado = { completo: false };
    suscripcion = servicio.conectar(quien, sesionDe(quien)).subscribe({
      next: function (mensaje: MessageEvent) {
        tipos.push(mensaje.type as string);
      },
      complete: function () {
        estado.completo = true;
      },
    });
    return { tipos, estado };
  }

  async function latir() {
    await jest.advanceTimersByTimeAsync(INTERVALO_LATIDO_MS);
  }

  it('avisa al conectar para que el cliente se sincronice', function () {
    expect(escuchar(ENCARGADA).tipos).toEqual(['conectado']);
  });

  it('con pedidos.ver_todos recibe todos los cambios de pedidos', function () {
    const { tipos } = escuchar(ENCARGADA);

    eventos.publicar({ empresaId: 1, creadoPorId: 3 });
    eventos.publicar({ empresaId: 1, creadoPorId: 9 });

    expect(tipos).toEqual(['conectado', 'pedidos', 'pedidos']);
  });

  it('con pedidos.ver_propios solo recibe los cambios de los pedidos que creó', function () {
    const { tipos } = escuchar(DISTRIBUIDOR);

    eventos.publicar({ empresaId: 1, creadoPorId: 9 });
    eventos.publicar({ empresaId: 1, creadoPorId: 3 });

    expect(tipos).toEqual(['conectado', 'pedidos']);
  });

  it('no entrega cambios de otra empresa, aunque el creador o los permisos coincidan', function () {
    const deLaEncargada = escuchar(ENCARGADA);
    const delDistribuidor = escuchar(DISTRIBUIDOR);

    eventos.publicar({ empresaId: 2, creadoPorId: 3 });
    eventos.publicar({ empresaId: 2, creadoPorId: 9 });

    expect(deLaEncargada.tipos).toEqual(['conectado']);
    expect(delDistribuidor.tipos).toEqual(['conectado']);
  });

  it('el evento no lleva datos del pedido', function () {
    const mensajes: MessageEvent[] = [];
    suscripcion = servicio.conectar(ENCARGADA, sesionDe(ENCARGADA)).subscribe(function (mensaje) {
      mensajes.push(mensaje);
    });

    eventos.publicar({ empresaId: 1, creadoPorId: 3 });

    expect(mensajes[1]).toEqual({ type: 'pedidos', data: {} });
  });

  it('revalida la sesión en cada latido y la mantiene si sigue vigente', async function () {
    seguridad.obtenerUsuarioVigente.mockResolvedValue(ENCARGADA);
    const { tipos, estado } = escuchar(ENCARGADA);

    await latir();
    await latir();

    expect(seguridad.obtenerUsuarioVigente).toHaveBeenCalledTimes(2);
    expect(seguridad.obtenerUsuarioVigente).toHaveBeenCalledWith(2, 1);
    expect(tipos).toEqual(['conectado', 'latido', 'latido']);
    expect(estado.completo).toBe(false);
  });

  it.each([
    ['el usuario se desactivó', null],
    ['la sesión es de otro usuario', usuario(99, ['pedidos.ver_todos'])],
    ['perdió el acceso a los pedidos', usuario(2, ['productos.ver'])],
    ['el usuario ya no es de la misma empresa', { ...ENCARGADA, empresaId: 2 }],
    ['la empresa se suspendió', { ...ENCARGADA, empresaSuspendida: true }],
    [
      'la cuenta pasó a exigir MFA y la sesión no lo tiene',
      usuario(2, ['pedidos.ver_todos', 'empleados.gestionar']),
    ],
  ])('cierra el canal si %s', async function (_caso, actual) {
    seguridad.obtenerUsuarioVigente.mockResolvedValue(actual);
    const { tipos, estado } = escuchar(ENCARGADA);

    await latir();
    eventos.publicar({ empresaId: 1, creadoPorId: 3 });

    expect(estado.completo).toBe(true);
    expect(tipos).toEqual(['conectado']);
  });

  it('cierra el canal si la sesión se cerró o venció, sin consultar al usuario', async function () {
    sesiones.sigueAbierta.mockResolvedValue(null);
    const { estado } = escuchar(ENCARGADA);

    await latir();

    expect(estado.completo).toBe(true);
    expect(seguridad.obtenerUsuarioVigente).not.toHaveBeenCalled();
  });

  it('cierra el canal si la revalidación falla, para que el cliente reconecte', async function () {
    seguridad.obtenerUsuarioVigente.mockRejectedValue(new Error('base caída'));
    const { estado } = escuchar(ENCARGADA);

    await latir();

    expect(estado.completo).toBe(true);
  });

  it('aplica el alcance nuevo si pierde pedidos.ver_todos pero conserva ver_propios', async function () {
    seguridad.obtenerUsuarioVigente.mockResolvedValue(usuario(2, ['pedidos.ver_propios']));
    const { tipos } = escuchar(ENCARGADA);

    eventos.publicar({ empresaId: 1, creadoPorId: 9 });
    await latir();
    eventos.publicar({ empresaId: 1, creadoPorId: 9 });
    eventos.publicar({ empresaId: 1, creadoPorId: 2 });

    expect(tipos).toEqual(['conectado', 'pedidos', 'latido', 'pedidos']);
  });

  it('al desconectarse deja de escuchar y de revalidar', async function () {
    seguridad.obtenerUsuarioVigente.mockResolvedValue(ENCARGADA);
    const { tipos } = escuchar(ENCARGADA);

    suscripcion?.unsubscribe();
    eventos.publicar({ empresaId: 1, creadoPorId: 3 });
    await latir();

    expect(tipos).toEqual(['conectado']);
    expect(seguridad.obtenerUsuarioVigente).not.toHaveBeenCalled();
  });

  it('cada conexión es independiente', function () {
    const primera = escuchar(ENCARGADA);
    const otra = servicio.conectar(DISTRIBUIDOR, sesionDe(DISTRIBUIDOR)).subscribe();
    const segunda: string[] = [];
    const tercera = servicio
      .conectar(DISTRIBUIDOR, sesionDe(DISTRIBUIDOR))
      .subscribe(function (mensaje) {
        segunda.push(mensaje.type as string);
      });

    eventos.publicar({ empresaId: 1, creadoPorId: 9 });

    expect(primera.tipos).toEqual(['conectado', 'pedidos']);
    expect(segunda).toEqual(['conectado']);
    otra.unsubscribe();
    tercera.unsubscribe();
  });
});
