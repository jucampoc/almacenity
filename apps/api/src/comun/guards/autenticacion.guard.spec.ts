import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AutenticadorSesionCuenta } from '../../seguridad/sesiones/autenticador-sesion-cuenta.service';
import { contextoDePeticion, ejecutarConContexto } from '../contexto/contexto-peticion';
import { CierreConEmpresaSuspendida } from '../decoradores/cierre-con-empresa-suspendida.decorator';
import { ControladorPlataforma } from '../decoradores/plataforma.decorator';
import { Publico } from '../decoradores/publico.decorator';
import { SesionCuenta } from '../decoradores/sesion-cuenta.decorator';
import type { SolicitudAutenticada, UsuarioAutenticado } from '../tipos/solicitud-autenticada';
import { AutenticacionGuard } from './autenticacion.guard';

class ControladorPrueba {
  @Publico()
  publica(this: void) {}

  protegida(this: void) {}

  @ControladorPlataforma()
  dePlataforma(this: void) {}

  @SesionCuenta()
  conSesionDeCuenta(this: void) {}

  @CierreConEmpresaSuspendida()
  cierre(this: void) {}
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
  const usuario: UsuarioAutenticado = {
    sub: 7,
    nombre: 'Encargada',
    empresaId: 3,
    clase: 'empleado',
    rolAsignado: null,
    permisos: [],
  };
  const sesion = {
    id: 11,
    empresaId: 3,
    usuarioId: 7,
    codigoEmpresa: 'bodega',
    seguro: true,
    venceEn: new Date(),
  };
  const autenticador = { autenticar: jest.fn() };
  const guard = new AutenticacionGuard(
    new Reflector(),
    autenticador as unknown as AutenticadorSesionCuenta,
  );
  const { publica, protegida, dePlataforma, conSesionDeCuenta, cierre } =
    ControladorPrueba.prototype;

  beforeEach(function () {
    autenticador.autenticar.mockReset();
    autenticador.autenticar.mockResolvedValue({ usuario, sesion });
  });

  function conEmpresa(cambios: object = {}): Partial<SolicitudAutenticada> {
    return { headers: { 'x-almacenity-empresa': 'bodega' }, ...cambios };
  }

  it.each([
    ['pública', publica],
    ['de plataforma', dePlataforma],
  ])('una ruta %s pasa sin autenticar ni fijar contexto', async function (_caso, manejador) {
    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(crearContexto(manejador, conEmpresa()))).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({});
    });
    expect(autenticador.autenticar).not.toHaveBeenCalled();
  });

  it('una ruta de plataforma sin su marca responde 404', async function () {
    const contexto = crearContexto(protegida, conEmpresa({ path: '/api/plataforma/empresas' }));

    await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(NotFoundException);
    expect(autenticador.autenticar).not.toHaveBeenCalled();
  });

  it.each([
    ['sin encabezados', {}],
    ['con un token Bearer, retirado por D296', { authorization: 'Bearer token.valido.x' }],
  ])('sin el encabezado de empresa responde 401 %s', async function (_caso, headers) {
    const solicitud: Partial<SolicitudAutenticada> = { headers };

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(crearContexto(protegida, solicitud))).rejects.toThrow(
        new UnauthorizedException('La sesión no es válida o expiró'),
      );
      expect(contextoDePeticion()).toEqual({});
    });
    expect(autenticador.autenticar).not.toHaveBeenCalled();
    expect(solicitud.usuario).toBeUndefined();
  });

  it('autentica con la cookie y fija el usuario, la sesión y la empresa de la petición', async function () {
    const solicitud = conEmpresa({ query: { empresaId: '99' }, body: { empresaId: 99 } });

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(crearContexto(protegida, solicitud))).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({ usuarioId: 7, empresaId: 3 });
    });
    expect(autenticador.autenticar).toHaveBeenCalledWith(solicitud, false);
    expect(solicitud.usuario).toEqual(usuario);
    expect(solicitud.sesionCuenta).toEqual(sesion);
  });

  it('una ruta con @SesionCuenta deja que el autenticador resuelva la falta del encabezado', async function () {
    const solicitud: Partial<SolicitudAutenticada> = { headers: {} };

    await ejecutarConContexto(async function () {
      await guard.canActivate(crearContexto(conSesionDeCuenta, solicitud));
    });
    expect(autenticador.autenticar).toHaveBeenCalledWith(solicitud, false);
  });

  it('solo la ruta marcada admite cerrar la sesión con la empresa suspendida', async function () {
    const solicitud = conEmpresa();

    await ejecutarConContexto(async function () {
      await guard.canActivate(crearContexto(cierre, solicitud));
    });
    expect(autenticador.autenticar).toHaveBeenCalledWith(solicitud, true);
  });

  it.each([
    ['una sesión inválida', new UnauthorizedException('La sesión no es válida o expiró')],
    ['una empresa suspendida', new ForbiddenException()],
  ])('propaga el rechazo de %s sin fijar contexto', async function (_caso, error) {
    autenticador.autenticar.mockRejectedValue(error);
    const solicitud = conEmpresa();

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(crearContexto(protegida, solicitud))).rejects.toBe(error);
      expect(contextoDePeticion()).toEqual({});
    });
    expect(solicitud.usuario).toBeUndefined();
  });

  it('falla si la petición no tiene contexto, en vez de seguir sin empresa', async function () {
    await expect(guard.canActivate(crearContexto(protegida, conEmpresa()))).rejects.toThrow(
      'La petición no tiene contexto; falta el middleware de contexto.',
    );
  });
});
