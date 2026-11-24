import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Rol } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { PermisosRepository } from './permisos.repository';
import {
  MENSAJE_PERMISO_DESCONOCIDO,
  MENSAJE_PERMISOS_DESARROLLADOR,
  MENSAJE_PERMISOS_PROPIOS,
  MENSAJE_USUARIO_INEXISTENTE,
  mensajePermisoExclusivo,
  PermisosService,
} from './permisos.service';

const TX = { soy: 'transaccion' };
const ACTOR: UsuarioAutenticado = {
  sub: 1,
  empresaId: 1,
  nombre: 'Desarrollador',
  rol: 'desarrollador',
  permisos: [],
};

describe('PermisosService.cambiarPermiso', function () {
  let servicio: PermisosService;
  const repositorio = {
    enTransaccion: jest.fn(),
    bloquearUsuario: jest.fn(),
    buscarTipoAjuste: jest.fn(),
    guardarAjuste: jest.fn(),
    eliminarAjuste: jest.fn(),
    registrarHistorial: jest.fn(),
    buscarUsuarioConAjustes: jest.fn(),
  };

  function prepararUsuario(rol: Rol, ajusteActual: 'concedido' | 'quitado' | null = null) {
    repositorio.bloquearUsuario.mockResolvedValue({ id: 7, rol });
    repositorio.buscarTipoAjuste.mockResolvedValue(ajusteActual);
    repositorio.buscarUsuarioConAjustes.mockResolvedValue({ id: 7, rol, permisos: [] });
  }

  function sinEscrituras() {
    expect(repositorio.guardarAjuste).not.toHaveBeenCalled();
    expect(repositorio.eliminarAjuste).not.toHaveBeenCalled();
    expect(repositorio.registrarHistorial).not.toHaveBeenCalled();
  }

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    const modulo = await Test.createTestingModule({
      providers: [PermisosService, { provide: PermisosRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(PermisosService);
  });

  describe('validaciones', function () {
    it('rechaza cambiar los propios permisos sin abrir la transacción', async function () {
      await expect(
        servicio.cambiarPermiso(1, 'costos.ver', { estado: 'concedido' }, ACTOR),
      ).rejects.toThrow(new BadRequestException(MENSAJE_PERMISOS_PROPIOS));
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    });

    it('rechaza un código desconocido sin abrir la transacción', async function () {
      await expect(
        servicio.cambiarPermiso(7, 'inventado.todo', { estado: 'concedido' }, ACTOR),
      ).rejects.toThrow(new BadRequestException(MENSAJE_PERMISO_DESCONOCIDO));
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    });

    it('responde 404 si el usuario no existe', async function () {
      repositorio.bloquearUsuario.mockResolvedValue(null);

      await expect(
        servicio.cambiarPermiso(99, 'costos.ver', { estado: 'concedido' }, ACTOR),
      ).rejects.toThrow(new NotFoundException(MENSAJE_USUARIO_INEXISTENTE));
      sinEscrituras();
    });

    it.each(['concedido', 'quitado', 'por_defecto'] as const)(
      'rechaza el estado %s sobre un desarrollador',
      async function (estado) {
        prepararUsuario('desarrollador');

        await expect(servicio.cambiarPermiso(7, 'costos.ver', { estado }, ACTOR)).rejects.toThrow(
          new BadRequestException(MENSAJE_PERMISOS_DESARROLLADOR),
        );
        sinEscrituras();
      },
    );

    it.each([
      ['permisos.administrar', 'dueno'],
      ['permisos.administrar', 'encargada'],
      ['mis_pedidos.crear', 'distribuidor'],
      ['mis_pedidos.ver', 'dueno'],
    ] as const)('rechaza %s, exclusivo de otro rol, para %s', async function (codigo, rol) {
      prepararUsuario(rol);

      await expect(
        servicio.cambiarPermiso(7, codigo, { estado: 'concedido' }, ACTOR),
      ).rejects.toThrow(new BadRequestException(mensajePermisoExclusivo(codigo, rol)));
      sinEscrituras();
    });

    it('el mensaje de exclusivo nombra el rol dueño del permiso', function () {
      expect(mensajePermisoExclusivo('mis_pedidos.ver', 'dueno')).toContain(
        'exclusivo del rol cliente',
      );
    });

    it('permite quitar a un cliente sus propios permisos exclusivos', async function () {
      prepararUsuario('cliente');

      await servicio.cambiarPermiso(7, 'mis_pedidos.crear', { estado: 'quitado' }, ACTOR);

      expect(repositorio.guardarAjuste).toHaveBeenCalledWith(TX, {
        usuarioId: 7,
        permiso: 'mis_pedidos.crear',
        tipo: 'quitado',
        asignadoPorId: 1,
      });
    });
  });

  describe('normalización', function () {
    it('concede un permiso que el rol no trae, con historial y autor', async function () {
      prepararUsuario('encargada');

      await servicio.cambiarPermiso(7, 'usuarios.gestionar', { estado: 'concedido' }, ACTOR);

      expect(repositorio.bloquearUsuario).toHaveBeenCalledWith(TX, 7);
      expect(repositorio.guardarAjuste).toHaveBeenCalledWith(TX, {
        usuarioId: 7,
        permiso: 'usuarios.gestionar',
        tipo: 'concedido',
        asignadoPorId: 1,
      });
      expect(repositorio.registrarHistorial).toHaveBeenCalledWith(TX, {
        usuarioId: 7,
        permiso: 'usuarios.gestionar',
        accion: 'conceder',
        realizadoPorId: 1,
      });
      expect(repositorio.eliminarAjuste).not.toHaveBeenCalled();
    });

    it('quita un permiso que el rol trae', async function () {
      prepararUsuario('encargada');

      await servicio.cambiarPermiso(7, 'costos.ver', { estado: 'quitado' }, ACTOR);

      expect(repositorio.guardarAjuste).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ tipo: 'quitado' }),
      );
      expect(repositorio.registrarHistorial).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ accion: 'quitar' }),
      );
    });

    it('conceder un permiso que el rol ya trae elimina el quitado previo', async function () {
      prepararUsuario('encargada', 'quitado');

      await servicio.cambiarPermiso(7, 'costos.ver', { estado: 'concedido' }, ACTOR);

      expect(repositorio.eliminarAjuste).toHaveBeenCalledWith(TX, 7, 'costos.ver');
      expect(repositorio.guardarAjuste).not.toHaveBeenCalled();
      expect(repositorio.registrarHistorial).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ accion: 'conceder' }),
      );
    });

    it('quitar un permiso que el rol no trae elimina el concedido previo', async function () {
      prepararUsuario('empacador', 'concedido');

      await servicio.cambiarPermiso(7, 'costos.ver', { estado: 'quitado' }, ACTOR);

      expect(repositorio.eliminarAjuste).toHaveBeenCalledWith(TX, 7, 'costos.ver');
      expect(repositorio.guardarAjuste).not.toHaveBeenCalled();
      expect(repositorio.registrarHistorial).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ accion: 'quitar' }),
      );
    });

    it('por_defecto elimina el ajuste existente y registra restablecer', async function () {
      prepararUsuario('empacador', 'concedido');

      await servicio.cambiarPermiso(7, 'costos.ver', { estado: 'por_defecto' }, ACTOR);

      expect(repositorio.eliminarAjuste).toHaveBeenCalledWith(TX, 7, 'costos.ver');
      expect(repositorio.registrarHistorial).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ accion: 'restablecer' }),
      );
    });

    it('cambia un concedido por un quitado en un solo ajuste', async function () {
      prepararUsuario('encargada', 'concedido');

      await servicio.cambiarPermiso(7, 'costos.ver', { estado: 'quitado' }, ACTOR);

      expect(repositorio.guardarAjuste).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ tipo: 'quitado' }),
      );
      expect(repositorio.registrarHistorial).toHaveBeenCalledTimes(1);
    });
  });

  describe('reintentos sin cambio', function () {
    it.each([
      ['concedido', 'empacador', 'costos.ver', 'concedido'],
      ['quitado', 'encargada', 'costos.ver', 'quitado'],
      ['concedido', 'encargada', 'costos.ver', null],
      ['quitado', 'empacador', 'costos.ver', null],
      ['por_defecto', 'empacador', 'costos.ver', null],
    ] as const)(
      'el estado %s para %s en %s con ajuste %s no escribe nada',
      async function (estado, rol, codigo, ajusteActual) {
        prepararUsuario(rol, ajusteActual);

        const permisos = await servicio.cambiarPermiso(7, codigo, { estado }, ACTOR);

        sinEscrituras();
        expect(permisos).toMatchObject({ usuarioId: 7, rol });
      },
    );
  });

  it('devuelve los permisos del usuario leídos dentro de la transacción', async function () {
    prepararUsuario('empacador');
    repositorio.buscarUsuarioConAjustes.mockResolvedValue({
      id: 7,
      rol: 'empacador',
      permisos: [
        {
          permiso: 'costos.ver',
          tipo: 'concedido',
          actualizadoEn: new Date('2026-10-14T15:00:00.000Z'),
          asignadoPor: { id: 1, nombre: 'Desarrollador' },
        },
      ],
    });

    const permisos = await servicio.cambiarPermiso(7, 'costos.ver', { estado: 'concedido' }, ACTOR);

    expect(repositorio.buscarUsuarioConAjustes).toHaveBeenCalledWith(7, TX);
    expect(permisos.efectivos).toEqual([
      'productos.ver',
      'costos.ver',
      'ubicaciones.gestionar',
      'empaque.gestionar',
    ]);
  });
});
