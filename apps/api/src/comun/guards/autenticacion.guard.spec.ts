import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { CargaToken } from '@almacenity/tipos';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { Publico } from '../decoradores/publico.decorator';
import type { SolicitudAutenticada } from '../tipos/solicitud-autenticada';
import { AutenticacionGuard } from './autenticacion.guard';

class ControladorPrueba {
  @Publico()
  publica(this: void) {}

  protegida(this: void) {}
}

function crearContexto(
  manejador: () => void,
  solicitud: Partial<SolicitudAutenticada>,
): ExecutionContext {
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
          return solicitud;
        },
      };
    },
  } as unknown as ExecutionContext;
}

describe('AutenticacionGuard', function () {
  const carga: CargaToken = { sub: 1, nombre: 'Dueño', rol: 'dueno' };
  const jwtSimulado = { verifyAsync: jest.fn() };
  const seguridadSimulada = { obtenerUsuarioVigente: jest.fn() };
  let guard: AutenticacionGuard;

  beforeEach(function () {
    jwtSimulado.verifyAsync.mockReset();
    seguridadSimulada.obtenerUsuarioVigente.mockReset();
    seguridadSimulada.obtenerUsuarioVigente.mockResolvedValue(carga);
    guard = new AutenticacionGuard(
      new Reflector(),
      jwtSimulado as unknown as JwtService,
      seguridadSimulada as unknown as SeguridadService,
    );
  });

  function crearContextoConToken(solicitud: Partial<SolicitudAutenticada>) {
    solicitud.headers = { authorization: 'Bearer token.valido.x' };
    return crearContexto(ControladorPrueba.prototype.protegida, solicitud);
  }

  it('deja pasar una ruta pública sin token', async function () {
    const contexto = crearContexto(ControladorPrueba.prototype.publica, { headers: {} });

    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(jwtSimulado.verifyAsync).not.toHaveBeenCalled();
  });

  it('responde 401 cuando falta el encabezado Authorization', async function () {
    const contexto = crearContexto(ControladorPrueba.prototype.protegida, { headers: {} });

    await expect(guard.canActivate(contexto)).rejects.toThrow(
      new UnauthorizedException('La sesión no es válida o expiró'),
    );
  });

  it('responde 401 cuando el token es inválido', async function () {
    jwtSimulado.verifyAsync.mockRejectedValue(new Error('firma inválida'));
    const contexto = crearContexto(ControladorPrueba.prototype.protegida, {
      headers: { authorization: 'Bearer token.invalido.x' },
    });

    await expect(guard.canActivate(contexto)).rejects.toThrow(
      new UnauthorizedException('La sesión no es válida o expiró'),
    );
  });

  it('deja pasar un token válido y guarda la carga en request.usuario', async function () {
    jwtSimulado.verifyAsync.mockResolvedValue(carga);
    const solicitud: Partial<SolicitudAutenticada> = {
      headers: { authorization: 'Bearer token.valido.x' },
    };
    const contexto = crearContexto(ControladorPrueba.prototype.protegida, solicitud);

    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(jwtSimulado.verifyAsync).toHaveBeenCalledWith('token.valido.x');
    expect(solicitud.usuario).toEqual(carga);
  });

  it('responde 401 si el usuario del token está inactivo o ya no existe', async function () {
    jwtSimulado.verifyAsync.mockResolvedValue(carga);
    seguridadSimulada.obtenerUsuarioVigente.mockResolvedValue(null);

    await expect(guard.canActivate(crearContextoConToken({}))).rejects.toThrow(
      new UnauthorizedException('La sesión no es válida o expiró'),
    );
    expect(seguridadSimulada.obtenerUsuarioVigente).toHaveBeenCalledWith(1);
  });

  it('guarda en request.usuario el rol y el nombre actuales de la base', async function () {
    jwtSimulado.verifyAsync.mockResolvedValue({ sub: 2, nombre: 'Antes', rol: 'encargada' });
    seguridadSimulada.obtenerUsuarioVigente.mockResolvedValue({
      sub: 2,
      nombre: 'Después',
      rol: 'empacador',
    });
    const solicitud: Partial<SolicitudAutenticada> = {};

    await expect(guard.canActivate(crearContextoConToken(solicitud))).resolves.toBe(true);
    expect(solicitud.usuario).toEqual({ sub: 2, nombre: 'Después', rol: 'empacador' });
  });
});
