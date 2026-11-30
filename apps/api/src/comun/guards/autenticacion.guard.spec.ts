import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { contextoDePeticion, ejecutarConContexto } from '../contexto/contexto-peticion';
import { EmpresaPublicaService, SIN_SUBDOMINIO } from '../empresa-publica/empresa-publica.service';
import { Publico } from '../decoradores/publico.decorator';
import type { SolicitudAutenticada, UsuarioAutenticado } from '../tipos/solicitud-autenticada';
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
  const vigente: UsuarioAutenticado = {
    sub: 7,
    nombre: 'Encargada',
    empresaId: 3,
    clase: 'empleado',
    rolAsignado: null,
    permisos: [],
  };
  const seguridadSimulada = { validarSesion: jest.fn() };
  const empresasSimuladas = { empresaDelHostPrivado: jest.fn() };
  let guard: AutenticacionGuard;

  beforeEach(function () {
    seguridadSimulada.validarSesion.mockReset();
    seguridadSimulada.validarSesion.mockResolvedValue(vigente);
    empresasSimuladas.empresaDelHostPrivado.mockReset();
    empresasSimuladas.empresaDelHostPrivado.mockResolvedValue(SIN_SUBDOMINIO);
    guard = new AutenticacionGuard(
      new Reflector(),
      seguridadSimulada as unknown as SeguridadService,
      empresasSimuladas as unknown as EmpresaPublicaService,
    );
  });

  function conToken(solicitud: Partial<SolicitudAutenticada> = {}) {
    solicitud.headers = { authorization: 'Bearer token.valido.x', ...solicitud.headers };
    return crearContexto(ControladorPrueba.prototype.protegida, solicitud);
  }

  it('deja pasar una ruta pública sin token y sin tocar el contexto', async function () {
    await ejecutarConContexto(async function () {
      await expect(
        guard.canActivate(crearContexto(ControladorPrueba.prototype.publica, { headers: {} })),
      ).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({});
    });
    expect(seguridadSimulada.validarSesion).not.toHaveBeenCalled();
  });

  it('responde 401 cuando falta el encabezado Authorization', async function () {
    const contexto = crearContexto(ControladorPrueba.prototype.protegida, { headers: {} });

    await expect(guard.canActivate(contexto)).rejects.toThrow(
      new UnauthorizedException('La sesión no es válida o expiró'),
    );
    expect(seguridadSimulada.validarSesion).not.toHaveBeenCalled();
  });

  it('responde 401 cuando la sesión no es válida', async function () {
    seguridadSimulada.validarSesion.mockResolvedValue(null);

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conToken())).rejects.toThrow(
        new UnauthorizedException('La sesión no es válida o expiró'),
      );
      expect(contextoDePeticion()).toEqual({});
    });
    expect(seguridadSimulada.validarSesion).toHaveBeenCalledWith('token.valido.x');
  });

  it('guarda el usuario vigente en la solicitud y su empresa en el contexto de la petición', async function () {
    const solicitud: Partial<SolicitudAutenticada> = {};

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conToken(solicitud))).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({ usuarioId: 7, empresaId: 3 });
    });
    expect(solicitud.usuario).toEqual(vigente);
  });

  it('ignora la empresa que envía el cliente en encabezados, consulta o cuerpo', async function () {
    const solicitud = {
      headers: { 'x-empresa-id': '99', empresaid: '99' },
      query: { empresaId: '99' },
      body: { empresaId: 99 },
    } as unknown as Partial<SolicitudAutenticada>;

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conToken(solicitud))).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({ usuarioId: 7, empresaId: 3 });
    });
    expect(seguridadSimulada.validarSesion).toHaveBeenCalledWith('token.valido.x');
  });

  it('deja pasar el token si el subdominio es de su misma empresa', async function () {
    empresasSimuladas.empresaDelHostPrivado.mockResolvedValue(3);
    const solicitud = { hostname: 'bodega.almacenity.co' } as Partial<SolicitudAutenticada>;

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conToken(solicitud))).resolves.toBe(true);
    });
    expect(empresasSimuladas.empresaDelHostPrivado).toHaveBeenCalledWith('bodega.almacenity.co');
  });

  it.each([
    ['de otra empresa', 4],
    ['desconocido', null],
  ])(
    'rechaza con 401 un token usado en un subdominio %s, sin fijar el contexto',
    async function (_caso, empresaDelHost) {
      empresasSimuladas.empresaDelHostPrivado.mockResolvedValue(empresaDelHost);
      const solicitud: Partial<SolicitudAutenticada> = {};

      await ejecutarConContexto(async function () {
        await expect(guard.canActivate(conToken(solicitud))).rejects.toThrow(
          new UnauthorizedException('La sesión no es válida o expiró'),
        );
        expect(contextoDePeticion()).toEqual({});
      });
      expect(solicitud.usuario).toBeUndefined();
    },
  );

  it('falla si la petición no tiene contexto, en vez de seguir sin empresa', async function () {
    await expect(guard.canActivate(conToken())).rejects.toThrow(
      'La petición no tiene contexto; falta el middleware de contexto.',
    );
  });
});
