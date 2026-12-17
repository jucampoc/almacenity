import { AlertasModule } from '../comun/alertas/alertas.module';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { hashSync } from 'bcryptjs';
import {
  CODIGO_EMPRESA_SUSPENDIDA,
  PERMISOS,
  PERMISOS_ROL_PREDETERMINADO,
} from '@almacenity/tipos';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { SeguridadController } from './seguridad.controller';
import { SeguridadModule } from './seguridad.module';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';
import { AvisoRegistroService } from './cuentas/aviso-registro.service';
import { IngresosMfaService } from './mfa/ingresos-mfa.service';

const CONTRASENA = 'clave-de-prueba';
const HASH = hashSync(CONTRASENA, 4);

function crearUsuario(activo: boolean) {
  return {
    id: 7,
    nombre: 'Encargada',
    telefono: '3000000001',
    correo: null,
    contrasenaHash: HASH,
    clase: 'empleado' as const,
    activo,
    creadoEn: new Date(),
    actualizadoEn: new Date(),
  };
}

describe('SeguridadModule', function () {
  let modulo: TestingModule;

  beforeEach(async function () {
    modulo = await Test.createTestingModule({
      imports: [
        AlertasModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            function () {
              return { JWT_SECRETO: 'secreto-de-prueba', JWT_EXPIRACION: '12h' };
            },
          ],
        }),
        PrismaModule,
        SeguridadModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
  });

  it('resuelve el servicio', function () {
    expect(modulo.get<SeguridadService>(SeguridadService)).toBeInstanceOf(SeguridadService);
  });

  it('resuelve el controlador', function () {
    expect(modulo.get<SeguridadController>(SeguridadController)).toBeInstanceOf(
      SeguridadController,
    );
  });
});

describe('SeguridadService.iniciarSesion', function () {
  let servicio: SeguridadService;
  const repositorioSimulado = {
    buscarUsuarioPorTelefonoEnEmpresaPublica: jest.fn(),
    buscarUsuarioPorId: jest.fn(),
    buscarUsuarioVigente: jest.fn(),
  };
  const jwtSimulado = { signAsync: jest.fn() };
  const ingresosSimulado = { crear: jest.fn() };
  const INGRESO = {
    token: '1.ficticio',
    venceEn: '2026-01-01T00:10:00.000Z',
    requiere: 'verificacion',
  };

  function vigenteDe(clase: string, permisos: string[] = []) {
    return {
      id: 7,
      nombre: 'Encargada',
      clase,
      empresaId: 1,
      rolId: 2,
      rolNombre: 'Rol',
      permisos,
      empresaSuspendida: false,
      versionCredencial: 3,
    };
  }

  beforeEach(async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockReset();
    repositorioSimulado.buscarUsuarioPorId.mockReset();
    repositorioSimulado.buscarUsuarioVigente.mockReset();
    repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(vigenteDe('empleado'));
    ingresosSimulado.crear.mockReset();
    ingresosSimulado.crear.mockResolvedValue(INGRESO);
    jwtSimulado.signAsync.mockReset();
    jwtSimulado.signAsync.mockResolvedValue('cabecera.carga.firma');
    const modulo = await Test.createTestingModule({
      providers: [
        SeguridadService,
        { provide: SeguridadRepository, useValue: repositorioSimulado },
        { provide: JwtService, useValue: jwtSimulado },
        { provide: IngresosMfaService, useValue: ingresosSimulado },
        { provide: AvisoRegistroService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get<SeguridadService>(SeguridadService);
  });

  it('devuelve token y usuario sin contrasenaHash cuando las credenciales son correctas', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(
      crearUsuario(true),
    );

    const respuesta = await servicio.iniciarSesion(
      { telefono: '3000000001', contrasena: CONTRASENA },
      1,
    );

    expect(respuesta).toEqual({
      tokenAcceso: 'cabecera.carga.firma',
      usuario: { id: 7, nombre: 'Encargada', clase: 'empleado' },
    });
    expect(jwtSimulado.signAsync).toHaveBeenCalledWith({
      sub: 7,
      nombre: 'Encargada',
    });
  });

  it('rechaza un usuario inexistente', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(null);

    await expect(
      servicio.iniciarSesion({ telefono: '3999999999', contrasena: CONTRASENA }, 1),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it('rechaza un usuario inactivo', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(
      crearUsuario(false),
    );

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: CONTRASENA }, 1),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it('rechaza una contraseña incorrecta', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(
      crearUsuario(true),
    );

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: 'otra-clave' }, 1),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it.each(['empleado', 'cliente', 'desarrollador'] as const)(
    'con la empresa suspendida y credenciales correctas, %s recibe 403 EMPRESA_SUSPENDIDA sin token (15i)',
    async function (clase) {
      repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue({
        ...crearUsuario(true),
        clase,
      });

      const error = await servicio
        .iniciarSesion({ telefono: '3000000001', contrasena: CONTRASENA }, 1, true)
        .catch(function (e: unknown) {
          return e;
        });

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toEqual(
        expect.objectContaining({ codigo: CODIGO_EMPRESA_SUSPENDIDA }),
      );
      expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
    },
  );

  it('con la empresa suspendida, una contraseña incorrecta recibe el mismo 401 genérico', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(
      crearUsuario(true),
    );

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: 'otra-clave' }, 1, true),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it('con la empresa suspendida, el dueño pasa a la verificación en dos pasos sin token', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue({
      ...crearUsuario(true),
      clase: 'dueno',
    });
    repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(vigenteDe('dueno'));

    const respuesta = await servicio.iniciarSesion(
      { telefono: '3000000001', contrasena: CONTRASENA },
      1,
      true,
    );

    expect(respuesta).toEqual({ mfa: INGRESO });
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it.each([
    ['dueno', []],
    ['desarrollador', []],
    ['empleado', ['empleados.gestionar']],
  ] as const)(
    'una cuenta %s con permisos %j recibe un ingreso con MFA pendiente y ningún token',
    async function (clase, permisos) {
      repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue({
        ...crearUsuario(true),
        clase,
      });
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(vigenteDe(clase, [...permisos]));

      const respuesta = await servicio.iniciarSesion(
        { telefono: '3000000001', contrasena: CONTRASENA },
        1,
      );

      expect(respuesta).toEqual({ mfa: INGRESO });
      expect(ingresosSimulado.crear).toHaveBeenCalledWith({
        empresaId: 1,
        usuarioId: 7,
        metodo: 'heredado',
      });
      expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['empleado', ['pedidos.ver', 'productos.gestionar']],
    ['cliente', ['mis_pedidos.ver']],
  ] as const)(
    'una cuenta %s sin ámbito administrativo conserva el token heredado sin MFA',
    async function (clase, permisos) {
      repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue({
        ...crearUsuario(true),
        clase,
      });
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(vigenteDe(clase, [...permisos]));

      const respuesta = await servicio.iniciarSesion(
        { telefono: '3000000001', contrasena: CONTRASENA },
        1,
      );

      expect(respuesta).toMatchObject({ tokenAcceso: 'cabecera.carga.firma' });
      expect(ingresosSimulado.crear).not.toHaveBeenCalled();
    },
  );

  it('si el ingreso con MFA no se puede crear, responde el 401 genérico', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue({
      ...crearUsuario(true),
      clase: 'dueno',
    });
    repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(vigenteDe('dueno'));
    ingresosSimulado.crear.mockResolvedValue(null);

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: CONTRASENA }, 1),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  describe('obtenerUsuarioVigente', function () {
    function vigente(cambios: Record<string, unknown> = {}) {
      return {
        id: 7,
        nombre: 'Empacador',
        clase: 'empleado',
        empresaId: 1,
        rolId: 3,
        rolNombre: 'Empacador',
        permisos: [...PERMISOS_ROL_PREDETERMINADO.empacador],
        ...cambios,
      };
    }

    it('devuelve la carga leída de la base con los permisos guardados en el rol', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(vigente());

      await expect(servicio.obtenerUsuarioVigente(7, 1)).resolves.toEqual({
        sub: 7,
        nombre: 'Empacador',
        empresaId: 1,
        clase: 'empleado',
        rolAsignado: { id: 3, nombre: 'Empacador', clase: 'empleado' },
        permisos: [...PERMISOS_ROL_PREDETERMINADO.empacador],
      });
      expect(repositorioSimulado.buscarUsuarioVigente).toHaveBeenCalledWith(7, 1);
    });

    it('usa los permisos guardados en el rol asignado', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(
        vigente({ permisos: ['costos.ver', 'empaque.gestionar'] }),
      );

      const sesion = await servicio.obtenerUsuarioVigente(7, 1);

      expect(sesion?.permisos).toEqual(['costos.ver', 'empaque.gestionar']);
    });

    it('descarta permisos reservados o desconocidos guardados en un rol de empleado', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(
        vigente({
          permisos: [
            'permisos.administrar',
            'usuarios.gestionar',
            'mis_pedidos.ver',
            'otro',
            'reportes.ver',
          ],
        }),
      );

      const sesion = await servicio.obtenerUsuarioVigente(7, 1);

      expect(sesion?.permisos).toEqual(['reportes.ver']);
    });

    it('el dueño conserva siempre usuarios.gestionar y roles.administrar', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(
        vigente({ clase: 'dueno', permisos: ['reportes.ver'] }),
      );

      const sesion = await servicio.obtenerUsuarioVigente(7, 1);

      expect(sesion?.permisos).toEqual(['usuarios.gestionar', 'roles.administrar', 'reportes.ver']);
    });

    it('el desarrollador tiene todos los permisos sin rol de empresa', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(
        vigente({
          clase: 'desarrollador',
          rolId: null,
          rolNombre: null,
          permisos: [],
        }),
      );

      const sesion = await servicio.obtenerUsuarioVigente(1, 1);

      expect(sesion?.permisos).toEqual([...PERMISOS]);
      expect(sesion?.rolAsignado).toBeNull();
    });

    it('devuelve null si el usuario no existe, está inactivo o es de otra empresa', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(null);

      await expect(servicio.obtenerUsuarioVigente(7, 2)).resolves.toBeNull();
    });
  });

  describe('obtenerPerfil', function () {
    it('devuelve el perfil sin contrasenaHash para un usuario vigente', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue({
        id: 7,
        nombre: 'Encargada',
        clase: 'empleado',
        empresaId: 1,
        rolId: 2,
        rolNombre: 'Encargada',
        permisos: [...PERMISOS_ROL_PREDETERMINADO.encargada],
      });
      repositorioSimulado.buscarUsuarioPorId.mockResolvedValue({
        ...crearUsuario(true),
        correo: 'encargada@ejemplo.com',
      });

      const perfil = await servicio.obtenerPerfil(7, 1);

      expect(perfil).toEqual({
        id: 7,
        nombre: 'Encargada',
        permisos: [...PERMISOS_ROL_PREDETERMINADO.encargada],
        telefono: '3000000001',
        correo: 'encargada@ejemplo.com',
        correoVerificado: true,
        clase: 'empleado',
        rolAsignado: { id: 2, nombre: 'Encargada', clase: 'empleado' },
        empresaSuspendida: false,
      });
      expect(JSON.stringify(perfil)).not.toMatch(/contrasena|hash/i);
    });

    it('responde 401 si el usuario no existe o está inactivo', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(null);

      await expect(servicio.obtenerPerfil(99, 1)).rejects.toThrow(
        new UnauthorizedException('La sesión no es válida o expiró'),
      );
    });
  });
});
