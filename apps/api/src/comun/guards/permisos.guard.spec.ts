import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permiso as CodigoPermiso } from '@almacenity/tipos';
import { Permiso, PermisosTodos } from '../decoradores/permiso.decorator';
import { ControladorPlataforma } from '../decoradores/plataforma.decorator';
import { Publico } from '../decoradores/publico.decorator';
import { SoloSesion } from '../decoradores/solo-sesion.decorator';
import type { UsuarioAutenticado } from '../tipos/solicitud-autenticada';
import { PermisosGuard } from './permisos.guard';

class ControladorPrueba {
  sinPermiso(this: void) {}

  @SoloSesion()
  soloSesion(this: void) {}

  @Permiso('categorias.gestionar')
  conPermiso(this: void) {}

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  conAlternativas(this: void) {}

  @Publico()
  @Permiso('categorias.gestionar')
  publico(this: void) {}

  @PermisosTodos('reportes.ver', 'costos.ver')
  conTodos(this: void) {}

  @Permiso('reportes.ver', 'pedidos.ver_todos')
  @PermisosTodos('costos.ver')
  conAlgunoYTodos(this: void) {}

  @Publico()
  @PermisosTodos('reportes.ver', 'costos.ver')
  publicoConTodos(this: void) {}

  @ControladorPlataforma()
  @Permiso('categorias.gestionar')
  dePlataforma(this: void) {}
}

function crearContexto(manejador: () => void, permisos: CodigoPermiso[] | null): ExecutionContext {
  const usuario: UsuarioAutenticado | undefined = permisos
    ? {
        sub: 1,
        nombre: 'Usuario',
        empresaId: 1,
        clase: 'dueno',
        rolAsignado: null,
        permisos,
      }
    : undefined;
  return {
    getHandler: function () {
      return manejador;
    },
    getClass: function () {
      return ControladorPrueba;
    },
    switchToHttp: function () {
      return {
        getRequest: function () {
          return { usuario };
        },
      };
    },
  } as unknown as ExecutionContext;
}

describe('PermisosGuard', function () {
  let guard: PermisosGuard;
  const ERROR = new ForbiddenException('No tienes permiso para realizar esta acción');

  beforeEach(function () {
    guard = new PermisosGuard(new Reflector());
  });

  it('responde 403 cuando la ruta autenticada no declara permiso ni @SoloSesion', function () {
    expect(function () {
      guard.canActivate(
        crearContexto(ControladorPrueba.prototype.sinPermiso, ['categorias.gestionar']),
      );
    }).toThrow(ERROR);
  });

  it('deja pasar con sesión una ruta marcada con @SoloSesion, sin exigir permisos', function () {
    expect(guard.canActivate(crearContexto(ControladorPrueba.prototype.soloSesion, []))).toBe(true);
  });

  it('responde 403 sin sesión en una ruta marcada con @SoloSesion', function () {
    expect(function () {
      guard.canActivate(crearContexto(ControladorPrueba.prototype.soloSesion, null));
    }).toThrow(ERROR);
  });

  it('deja pasar a quien tiene el permiso', function () {
    expect(
      guard.canActivate(
        crearContexto(ControladorPrueba.prototype.conPermiso, ['categorias.gestionar']),
      ),
    ).toBe(true);
  });

  it('responde 403 a quien no tiene el permiso, sin importar su rol', function () {
    expect(function () {
      guard.canActivate(
        crearContexto(ControladorPrueba.prototype.conPermiso, ['usuarios.gestionar']),
      );
    }).toThrow(ERROR);
  });

  it('con varios permisos basta tener uno', function () {
    expect(
      guard.canActivate(
        crearContexto(ControladorPrueba.prototype.conAlternativas, ['pedidos.ver_propios']),
      ),
    ).toBe(true);
    expect(function () {
      guard.canActivate(
        crearContexto(ControladorPrueba.prototype.conAlternativas, ['pedidos.gestionar_todos']),
      );
    }).toThrow(ERROR);
  });

  it('responde 403 si no hay usuario en la solicitud', function () {
    expect(function () {
      guard.canActivate(crearContexto(ControladorPrueba.prototype.conPermiso, null));
    }).toThrow(ERROR);
  });

  it('con PermisosTodos exige cada uno de los permisos', function () {
    expect(
      guard.canActivate(
        crearContexto(ControladorPrueba.prototype.conTodos, ['costos.ver', 'reportes.ver']),
      ),
    ).toBe(true);
    for (const permisos of [['reportes.ver'], ['costos.ver'], []] as CodigoPermiso[][]) {
      expect(function () {
        guard.canActivate(crearContexto(ControladorPrueba.prototype.conTodos, permisos));
      }).toThrow(ERROR);
    }
  });

  it('combinado con Permiso exige uno de los alternativos y todos los obligatorios', function () {
    expect(
      guard.canActivate(
        crearContexto(ControladorPrueba.prototype.conAlgunoYTodos, [
          'pedidos.ver_todos',
          'costos.ver',
        ]),
      ),
    ).toBe(true);
    for (const permisos of [
      ['reportes.ver'],
      ['costos.ver'],
      ['reportes.ver', 'pedidos.ver_todos'],
    ] as CodigoPermiso[][]) {
      expect(function () {
        guard.canActivate(crearContexto(ControladorPrueba.prototype.conAlgunoYTodos, permisos));
      }).toThrow(ERROR);
    }
  });

  it('con PermisosTodos responde 403 si no hay usuario y deja pasar si la ruta es pública', function () {
    expect(function () {
      guard.canActivate(crearContexto(ControladorPrueba.prototype.conTodos, null));
    }).toThrow(ERROR);
    expect(
      guard.canActivate(crearContexto(ControladorPrueba.prototype.publicoConTodos, null)),
    ).toBe(true);
  });

  it('deja pasar una ruta pública', function () {
    expect(guard.canActivate(crearContexto(ControladorPrueba.prototype.publico, null))).toBe(true);
  });

  it('no corre en rutas con la marca de plataforma, que tienen su propio guard', function () {
    expect(guard.canActivate(crearContexto(ControladorPrueba.prototype.dePlataforma, null))).toBe(
      true,
    );
  });
});
