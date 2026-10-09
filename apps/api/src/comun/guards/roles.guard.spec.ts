import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { CargaToken, Rol } from '@almacenity/tipos';
import { Roles } from '../decoradores/roles.decorator';
import { RolesGuard } from './roles.guard';

class ControladorPrueba {
  sinRoles(this: void) {}

  @Roles('encargada', 'empacador')
  conRoles(this: void) {}
}

function crearContexto(manejador: () => void, rol: Rol): ExecutionContext {
  const usuario: CargaToken = { sub: 1, nombre: 'Usuario', rol };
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

describe('RolesGuard', function () {
  let guard: RolesGuard;

  beforeEach(function () {
    guard = new RolesGuard(new Reflector());
  });

  it('deja pasar cuando la ruta no tiene @Roles', function () {
    expect(guard.canActivate(crearContexto(ControladorPrueba.prototype.sinRoles, 'cliente'))).toBe(
      true,
    );
  });

  it('deja pasar un rol permitido', function () {
    expect(
      guard.canActivate(crearContexto(ControladorPrueba.prototype.conRoles, 'encargada')),
    ).toBe(true);
  });

  it('responde 403 a un rol no permitido', function () {
    expect(function () {
      guard.canActivate(crearContexto(ControladorPrueba.prototype.conRoles, 'distribuidor'));
    }).toThrow(new ForbiddenException('No tienes permiso para realizar esta acción'));
  });

  it('deja pasar al dueño aunque no esté en la lista', function () {
    expect(guard.canActivate(crearContexto(ControladorPrueba.prototype.conRoles, 'dueno'))).toBe(
      true,
    );
  });
});
