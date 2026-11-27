import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { MENSAJE_SOLO_ADMINISTRACION } from '../administracion';
import type { FilaRol, RolBloqueado, RolesRepository } from './roles.repository';
import { MENSAJE_ROL_INEXISTENTE, RolesService } from './roles.service';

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

  it('el desarrollador crea un rol y el historial y los permisos quedan a su nombre', async function () {
    await servicio.crear({ nombre: 'Bodega nocturna', permisos: ['productos.ver'] }, DESARROLLADOR);

    expect(repositorio.agregarPermisos).toHaveBeenCalledWith(TX, 20, ['productos.ver'], 5);
    expect(repositorio.registrarHistorial).toHaveBeenCalledWith(TX, [
      { rolId: 20, nombreRol: 'Bodega nocturna', accion: 'creado', realizadoPorId: 5 },
      {
        rolId: 20,
        nombreRol: 'Bodega nocturna',
        accion: 'permiso_agregado',
        permiso: 'productos.ver',
        realizadoPorId: 5,
      },
    ]);
  });

  it('el desarrollador renombra y cambia permisos con su id como autor', async function () {
    repositorio.buscar.mockResolvedValue(fila());

    await servicio.actualizar(
      20,
      { nombre: 'Turno noche', permisos: ['alertas.ver'], versionEsperada: VERSION.toISOString() },
      DESARROLLADOR,
    );

    expect(repositorio.actualizarNombre).toHaveBeenCalledWith(TX, 20, 'Turno noche');
    expect(repositorio.agregarPermisos).toHaveBeenCalledWith(TX, 20, ['alertas.ver'], 5);
    expect(autores()).toEqual([5, 5, 5]);
  });

  it('el desarrollador elimina un rol de empleado sin usuarios y el historial queda a su nombre', async function () {
    await servicio.eliminar(20, DESARROLLADOR);

    expect(repositorio.eliminar).toHaveBeenCalledWith(TX, 20);
    expect(autores()).toEqual([5]);
  });

  it('el dueño sigue administrando con su propio id como autor', async function () {
    await servicio.eliminar(20, DUENO);

    expect(autores()).toEqual([1]);
  });

  it('un rol de otra empresa o inexistente responde 404 también al desarrollador', async function () {
    repositorio.bloquear.mockResolvedValue(null);

    await expect(
      servicio.actualizar(
        20,
        { nombre: 'X', versionEsperada: VERSION.toISOString() },
        DESARROLLADOR,
      ),
    ).rejects.toThrow(new NotFoundException(MENSAJE_ROL_INEXISTENTE));
    await expect(servicio.eliminar(20, DESARROLLADOR)).rejects.toThrow(
      new NotFoundException(MENSAJE_ROL_INEXISTENTE),
    );
    expect(repositorio.registrarHistorial).not.toHaveBeenCalled();
  });

  it('la encargada no crea, edita ni elimina roles, aunque tenga roles.administrar', async function () {
    for (const operacion of [
      function () {
        return servicio.crear({ nombre: 'Otro', permisos: [] }, ENCARGADA);
      },
      function () {
        return servicio.actualizar(
          20,
          { nombre: 'Otro', versionEsperada: VERSION.toISOString() },
          ENCARGADA,
        );
      },
      function () {
        return servicio.eliminar(20, ENCARGADA);
      },
    ]) {
      await expect(
        Promise.resolve().then(function (): Promise<unknown> {
          return operacion();
        }),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION));
    }
    expect(repositorio.enTransaccion).not.toHaveBeenCalled();
  });
});
