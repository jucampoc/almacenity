import type { AvisoRegistroService } from '../../seguridad/cuentas/aviso-registro.service';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { CODIGO_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import type { SeguridadRepository } from '../../seguridad/seguridad.repository';
import type { IngresosMfaService } from '../../seguridad/mfa/ingresos-mfa.service';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { contextoDePeticion, ejecutarConContexto } from '../contexto/contexto-peticion';
import { EmpresaPublicaService, SIN_SUBDOMINIO } from '../empresa-publica/empresa-publica.service';
import { ControladorPlataforma } from '../decoradores/plataforma.decorator';
import { Publico } from '../decoradores/publico.decorator';
import { SesionCuenta } from '../decoradores/sesion-cuenta.decorator';
import type { AutenticadorSesionCuenta } from '../../seguridad/sesiones/autenticador-sesion-cuenta.service';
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
  const empresasSimuladas = {
    empresaDelHostPrivado: jest.fn(),
    exigeSubdominioPrivado: jest.fn(),
  };
  const autenticadorSimulado = { autenticar: jest.fn() };
  let guard: AutenticacionGuard;

  beforeEach(function () {
    seguridadSimulada.validarSesion.mockReset();
    seguridadSimulada.validarSesion.mockResolvedValue(vigente);
    empresasSimuladas.empresaDelHostPrivado.mockReset();
    empresasSimuladas.empresaDelHostPrivado.mockResolvedValue(SIN_SUBDOMINIO);
    empresasSimuladas.exigeSubdominioPrivado.mockReset();
    empresasSimuladas.exigeSubdominioPrivado.mockResolvedValue(false);
    guard = new AutenticacionGuard(
      new Reflector(),
      seguridadSimulada as unknown as SeguridadService,
      empresasSimuladas as unknown as EmpresaPublicaService,
      autenticadorSimulado as unknown as AutenticadorSesionCuenta,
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

  it('no corre en rutas con la marca de plataforma: no lee el token ni fija contexto de empresa', async function () {
    await ejecutarConContexto(async function () {
      await expect(
        guard.canActivate(
          crearContexto(ControladorPrueba.prototype.dePlataforma, {
            headers: { authorization: 'Bearer token.valido.x' },
          }),
        ),
      ).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({});
    });
    expect(seguridadSimulada.validarSesion).not.toHaveBeenCalled();
    expect(empresasSimuladas.empresaDelHostPrivado).not.toHaveBeenCalled();
  });

  it('en rutas con sesión de cuenta autentica con la cookie, no con el token heredado', async function () {
    const sesion = {
      id: 11,
      empresaId: 3,
      usuarioId: 7,
      codigoEmpresa: 'bodega',
      seguro: true,
      venceEn: new Date(),
    };
    autenticadorSimulado.autenticar.mockResolvedValue({ usuario: vigente, sesion });
    const solicitud: Partial<SolicitudAutenticada> = {
      headers: { authorization: 'Bearer token.valido.x' },
    };

    await ejecutarConContexto(async function () {
      await expect(
        guard.canActivate(crearContexto(ControladorPrueba.prototype.conSesionDeCuenta, solicitud)),
      ).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({ usuarioId: 7, empresaId: 3 });
    });
    expect(solicitud.usuario).toEqual(vigente);
    expect(solicitud.sesionCuenta).toEqual(sesion);
    expect(seguridadSimulada.validarSesion).not.toHaveBeenCalled();
  });

  it('en rutas con sesión de cuenta propaga el rechazo del autenticador sin fijar contexto', async function () {
    autenticadorSimulado.autenticar.mockRejectedValue(
      new UnauthorizedException('La sesión no es válida o expiró'),
    );

    await ejecutarConContexto(async function () {
      await expect(
        guard.canActivate(
          crearContexto(ControladorPrueba.prototype.conSesionDeCuenta, { headers: {} }),
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(contextoDePeticion()).toEqual({});
    });
  });

  it('con el encabezado de empresa autentica cualquier ruta privada con la cookie e ignora el token heredado', async function () {
    const sesion = {
      id: 12,
      empresaId: 3,
      usuarioId: 7,
      codigoEmpresa: 'bodega',
      seguro: true,
      venceEn: new Date(),
    };
    autenticadorSimulado.autenticar.mockResolvedValue({ usuario: vigente, sesion });
    const solicitud: Partial<SolicitudAutenticada> = {
      headers: { authorization: 'Bearer token.valido.x', 'x-almacenity-empresa': 'bodega' },
    };

    await ejecutarConContexto(async function () {
      await expect(
        guard.canActivate(crearContexto(ControladorPrueba.prototype.protegida, solicitud)),
      ).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({ usuarioId: 7, empresaId: 3 });
    });
    expect(autenticadorSimulado.autenticar).toHaveBeenCalledWith(solicitud);
    expect(solicitud.sesionCuenta).toEqual(sesion);
    expect(seguridadSimulada.validarSesion).not.toHaveBeenCalled();
    expect(empresasSimuladas.empresaDelHostPrivado).not.toHaveBeenCalled();
  });

  it('con el encabezado de empresa no recurre al token heredado si la cookie no es válida', async function () {
    autenticadorSimulado.autenticar.mockRejectedValue(
      new UnauthorizedException('La sesión no es válida o expiró'),
    );
    const contexto = crearContexto(ControladorPrueba.prototype.protegida, {
      headers: { authorization: 'Bearer token.valido.x', 'x-almacenity-empresa': 'bodega' },
    });

    await expect(guard.canActivate(contexto)).rejects.toThrow(UnauthorizedException);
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

  it('sin subdominio y con varias empresas responde 401 sin fijar el contexto (15f)', async function () {
    empresasSimuladas.exigeSubdominioPrivado.mockResolvedValue(true);
    const solicitud: Partial<SolicitudAutenticada> = {};

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conToken(solicitud))).rejects.toThrow(
        new UnauthorizedException('La sesión no es válida o expiró'),
      );
      expect(contextoDePeticion()).toEqual({});
    });
    expect(solicitud.usuario).toBeUndefined();
  });

  it('con subdominio no consulta si hay varias empresas', async function () {
    empresasSimuladas.empresaDelHostPrivado.mockResolvedValue(3);

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conToken())).resolves.toBe(true);
    });
    expect(empresasSimuladas.exigeSubdominioPrivado).not.toHaveBeenCalled();
  });

  it.each([
    ['dueno', 'GET'],
    ['dueno', 'HEAD'],
  ] as const)(
    'con la empresa suspendida, %s pasa en %s y fija el contexto (15i)',
    async function (clase, metodo) {
      seguridadSimulada.validarSesion.mockResolvedValue({
        ...vigente,
        clase,
        empresaSuspendida: true,
      });

      await ejecutarConContexto(async function () {
        await expect(guard.canActivate(conToken({ method: metodo }))).resolves.toBe(true);
        expect(contextoDePeticion()).toEqual({ usuarioId: 7, empresaId: 3 });
      });
    },
  );

  it.each([
    ['dueno', 'POST'],
    ['dueno', 'PATCH'],
    ['dueno', 'DELETE'],
    ['empleado', 'GET'],
    ['empleado', 'POST'],
    ['cliente', 'GET'],
    ['desarrollador', 'GET'],
  ] as const)(
    'con la empresa suspendida, %s en %s recibe 403 EMPRESA_SUSPENDIDA sin fijar el contexto (15i)',
    async function (clase, metodo) {
      seguridadSimulada.validarSesion.mockResolvedValue({
        ...vigente,
        clase,
        empresaSuspendida: true,
      });
      const solicitud: Partial<SolicitudAutenticada> = { method: metodo };

      await ejecutarConContexto(async function () {
        const error = await guard.canActivate(conToken(solicitud)).catch(function (e: unknown) {
          return e;
        });
        expect(error).toBeInstanceOf(ForbiddenException);
        expect((error as ForbiddenException).getResponse()).toEqual(
          expect.objectContaining({ codigo: CODIGO_EMPRESA_SUSPENDIDA }),
        );
        expect(contextoDePeticion()).toEqual({});
      });
      expect(solicitud.usuario).toBeUndefined();
    },
  );

  it('con la empresa activa, un empleado escribe normalmente', async function () {
    seguridadSimulada.validarSesion.mockResolvedValue({ ...vigente, empresaSuspendida: false });

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conToken({ method: 'POST' }))).resolves.toBe(true);
    });
  });

  it('falla si la petición no tiene contexto, en vez de seguir sin empresa', async function () {
    await expect(guard.canActivate(conToken())).rejects.toThrow(
      'La petición no tiene contexto; falta el middleware de contexto.',
    );
  });
});

describe('AutenticacionGuard con la validación real del token', function () {
  const jwt = new JwtService({ secret: 'secreto-del-guard', signOptions: { expiresIn: '1h' } });
  const repositorio = { buscarUsuarioVigente: jest.fn() };
  const empresas = {
    empresaDelHostPrivado: jest.fn(),
    exigeSubdominioPrivado: jest.fn().mockResolvedValue(false),
  };
  const guard = new AutenticacionGuard(
    new Reflector(),
    new SeguridadService(
      repositorio as unknown as SeguridadRepository,
      jwt,
      {} as IngresosMfaService,
      {} as AvisoRegistroService,
    ),
    empresas as unknown as EmpresaPublicaService,
    { autenticar: jest.fn() } as unknown as AutenticadorSesionCuenta,
  );

  beforeEach(function () {
    repositorio.buscarUsuarioVigente.mockReset();
    repositorio.buscarUsuarioVigente.mockResolvedValue({
      id: 7,
      nombre: 'Encargada',
      clase: 'empleado',
      empresaId: 1,
      rolId: 2,
      rolNombre: 'Encargada',
      permisos: [],
      versionCredencial: 1,
    });
    empresas.empresaDelHostPrivado.mockReset();
    empresas.empresaDelHostPrivado.mockResolvedValue(SIN_SUBDOMINIO);
  });

  function conCarga(token: string, solicitud: Partial<SolicitudAutenticada> = {}) {
    solicitud.headers = { authorization: `Bearer ${token}` };
    return crearContexto(ControladorPrueba.prototype.protegida, solicitud);
  }

  it.each([
    ['token antiguo sin empresa', { sub: 7, nombre: 'Encargada', rol: 'encargada' }],
    ['empresaId en texto', { sub: 7, nombre: 'Encargada', empresaId: '1' }],
    ['empresaId nulo', { sub: 7, nombre: 'Encargada', empresaId: null }],
    ['sub en texto', { sub: '7', nombre: 'Encargada', empresaId: 1 }],
    ['sin sub', { nombre: 'Encargada', empresaId: 1 }],
  ])(
    '%s: 401 genérico, sin contexto, sin consultar al usuario ni al host',
    async function (_caso, carga) {
      const solicitud: Partial<SolicitudAutenticada> = {};
      const token = await jwt.signAsync(carga);

      await ejecutarConContexto(async function () {
        await expect(guard.canActivate(conCarga(token, solicitud))).rejects.toThrow(
          new UnauthorizedException('La sesión no es válida o expiró'),
        );
        expect(contextoDePeticion()).toEqual({});
      });
      expect(solicitud.usuario).toBeUndefined();
      expect(repositorio.buscarUsuarioVigente).not.toHaveBeenCalled();
      expect(empresas.empresaDelHostPrivado).not.toHaveBeenCalled();
    },
  );

  it('un token válido fija el usuario y la empresa del token', async function () {
    const solicitud: Partial<SolicitudAutenticada> = {};
    const token = await jwt.signAsync({ sub: 7, nombre: 'Encargada', empresaId: 1, vc: 1 });

    await ejecutarConContexto(async function () {
      await expect(guard.canActivate(conCarga(token, solicitud))).resolves.toBe(true);
      expect(contextoDePeticion()).toEqual({ usuarioId: 7, empresaId: 1 });
    });
    expect(repositorio.buscarUsuarioVigente).toHaveBeenCalledWith(7, 1);
  });
});
