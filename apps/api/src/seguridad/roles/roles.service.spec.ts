import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { MENSAJE_SOLO_ADMINISTRACION } from '../administracion';
import type { FilaRol, RolBloqueado, RolesRepository } from './roles.repository';
import { MENSAJE_ROL_EN_USO, MENSAJE_ROL_INEXISTENTE, RolesService } from './roles.service';

const VERSION = new Date('2026-11-20T10:00:00.000Z');
const TX = { soy: 'transaccion' };

function actor(sub: number, clase: ClaseUsuario): UsuarioAutenticado {
  return {
    sub,
    nombre: `Actor ${sub}`,
    empresaId: 1,
    clase,
    rolAsignado: null,
    permisos: ['roles.administrar', 'usuarios.gestionar'],
  };
}

const DESARROLLADOR = actor(5, 'desarrollador');
const DUENO = actor(1, 'dueno');
const ENCARGADA = actor(2, 'empleado');

function fila(cambios: Partial<FilaRol> = {}): FilaRol {
  return {
    id: 20,
    nombre: 'Bodega nocturna',
    clase: 'empleado',
    protegido: false,
    predeterminado: false,
    actualizadoEn: VERSION,
    permisos: [{ permiso: 'productos.ver' }],
    ...cambios,
  };
}

function bloqueado(cambios: Partial<RolBloqueado> = {}): RolBloqueado {
  return {
    id: 20,
    nombre: 'Bodega nocturna',
    clase: 'empleado',
    protegido: false,
    actualizadoEn: VERSION,
    ...cambios,
  };
}

describe('RolesService: quién administra los roles', function () {
  const repositorio = {
    enTransaccion: jest.fn(),
    bloquearNombres: jest.fn(),
    existeNombre: jest.fn(),
    crear: jest.fn(),
    agregarPermisos: jest.fn(),
    quitarPermisos: jest.fn(),
    registrarHistorial: jest.fn(),
    buscar: jest.fn(),
    bloquear: jest.fn(),
    actualizarNombre: jest.fn(),
    tocar: jest.fn(),
    contarUsuarios: jest.fn(),
    moverInvitaciones: jest.fn(),
    eliminar: jest.fn(),
  };
  const servicio = new RolesService(repositorio as unknown as RolesRepository);

  beforeEach(function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.existeNombre.mockResolvedValue(false);
    repositorio.crear.mockResolvedValue(20);
    repositorio.buscar.mockResolvedValue(fila());
    repositorio.bloquear.mockResolvedValue(bloqueado());
    repositorio.contarUsuarios.mockResolvedValue({ rolId: 20, activos: 0, inactivos: 0 });
  });

  function autores(): number[] {
    return (repositorio.registrarHistorial.mock.calls as [unknown, { realizadoPorId: number }[]][])
      .flatMap(function ([, entradas]) {
        return entradas;
      })
      .map(function (entrada) {
        return entrada.realizadoPorId;
      });
  }

  it('el dueño crea un rol y el historial y los permisos quedan a su nombre', async function () {
    await servicio.crear({ nombre: 'Bodega nocturna', permisos: ['productos.ver'] }, DUENO);

    expect(repositorio.agregarPermisos).toHaveBeenCalledWith(TX, 20, ['productos.ver'], 1);
    expect(repositorio.registrarHistorial).toHaveBeenCalledWith(TX, [
      { rolId: 20, nombreRol: 'Bodega nocturna', accion: 'creado', realizadoPorId: 1 },
      {
        rolId: 20,
        nombreRol: 'Bodega nocturna',
        accion: 'permiso_agregado',
        permiso: 'productos.ver',
        realizadoPorId: 1,
      },
    ]);
  });

  it('el dueño renombra y cambia permisos con su id como autor', async function () {
    repositorio.buscar.mockResolvedValue(fila());

    await servicio.actualizar(
      20,
      { nombre: 'Turno noche', permisos: ['alertas.ver'], versionEsperada: VERSION.toISOString() },
      DUENO,
    );

    expect(repositorio.actualizarNombre).toHaveBeenCalledWith(TX, 20, 'Turno noche');
    expect(repositorio.agregarPermisos).toHaveBeenCalledWith(TX, 20, ['alertas.ver'], 1);
    expect(autores()).toEqual([1, 1, 1]);
  });

  it('el dueño elimina un rol de empleado sin usuarios y el historial queda a su nombre', async function () {
    repositorio.moverInvitaciones.mockResolvedValue(true);
    await servicio.eliminar(20, DUENO);

    expect(repositorio.eliminar).toHaveBeenCalledWith(TX, 20);
    expect(autores()).toEqual([1]);
  });

  it('si una invitación no puede pasar a «Empleado», el rol no se elimina (D248)', async function () {
    repositorio.moverInvitaciones.mockResolvedValue(false);
    await expect(servicio.eliminar(20, DUENO)).rejects.toThrow(MENSAJE_ROL_EN_USO);
    expect(repositorio.eliminar).not.toHaveBeenCalled();
  });

  it('un rol de otra empresa o inexistente responde 404', async function () {
    repositorio.bloquear.mockResolvedValue(null);

    await expect(
      servicio.actualizar(20, { nombre: 'X', versionEsperada: VERSION.toISOString() }, DUENO),
    ).rejects.toThrow(new NotFoundException(MENSAJE_ROL_INEXISTENTE));
    await expect(servicio.eliminar(20, DUENO)).rejects.toThrow(
      new NotFoundException(MENSAJE_ROL_INEXISTENTE),
    );
    expect(repositorio.registrarHistorial).not.toHaveBeenCalled();
  });

  it.each([
    ['la encargada', ENCARGADA],
    ['el desarrollador', DESARROLLADOR],
  ])(
    '%s no crea, edita ni elimina roles, aunque tenga roles.administrar',
    async function (_caso, quien) {
      for (const operacion of [
        function () {
          return servicio.crear({ nombre: 'Otro', permisos: [] }, quien);
        },
        function () {
          return servicio.actualizar(
            20,
            { nombre: 'Otro', versionEsperada: VERSION.toISOString() },
            quien,
          );
        },
        function () {
          return servicio.eliminar(20, quien);
        },
      ]) {
        await expect(
          Promise.resolve().then(function (): Promise<unknown> {
            return operacion();
          }),
        ).rejects.toThrow(new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION));
      }
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    },
  );
});
