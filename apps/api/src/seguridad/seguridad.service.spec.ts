import { UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { hashSync } from 'bcryptjs';
import { PERMISOS, PERMISOS_POR_ROL } from '@almacenity/tipos';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { SeguridadController } from './seguridad.controller';
import { SeguridadModule } from './seguridad.module';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';

const CONTRASENA = 'clave-de-prueba';
const HASH = hashSync(CONTRASENA, 4);

function crearUsuario(activo: boolean) {
  return {
    id: 7,
    nombre: 'Encargada',
    telefono: '3000000001',
    correo: null,
    contrasenaHash: HASH,
    rol: 'encargada' as const,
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
    buscarUsuarioPorTelefonoSinEmpresa: jest.fn(),
    buscarUsuarioPorId: jest.fn(),
    buscarUsuarioVigente: jest.fn(),
  };
  const jwtSimulado = { signAsync: jest.fn() };

  beforeEach(async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoSinEmpresa.mockReset();
    repositorioSimulado.buscarUsuarioPorId.mockReset();
    repositorioSimulado.buscarUsuarioVigente.mockReset();
    jwtSimulado.signAsync.mockReset();
    jwtSimulado.signAsync.mockResolvedValue('cabecera.carga.firma');
    const modulo = await Test.createTestingModule({
      providers: [
        SeguridadService,
        { provide: SeguridadRepository, useValue: repositorioSimulado },
        { provide: JwtService, useValue: jwtSimulado },
      ],
    }).compile();
    servicio = modulo.get<SeguridadService>(SeguridadService);
  });

  it('devuelve token y usuario sin contrasenaHash cuando las credenciales son correctas', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoSinEmpresa.mockResolvedValue(crearUsuario(true));

    const respuesta = await servicio.iniciarSesion({
      telefono: '3000000001',
      contrasena: CONTRASENA,
    });

    expect(respuesta).toEqual({
      tokenAcceso: 'cabecera.carga.firma',
      usuario: { id: 7, nombre: 'Encargada', rol: 'encargada' },
    });
    expect(jwtSimulado.signAsync).toHaveBeenCalledWith({
      sub: 7,
      nombre: 'Encargada',
      rol: 'encargada',
    });
  });

  it('rechaza un usuario inexistente', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoSinEmpresa.mockResolvedValue(null);

    await expect(
      servicio.iniciarSesion({ telefono: '3999999999', contrasena: CONTRASENA }),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it('rechaza un usuario inactivo', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoSinEmpresa.mockResolvedValue(crearUsuario(false));

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: CONTRASENA }),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it('rechaza una contraseña incorrecta', async function () {
    repositorioSimulado.buscarUsuarioPorTelefonoSinEmpresa.mockResolvedValue(crearUsuario(true));

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: 'otra-clave' }),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  describe('obtenerUsuarioVigente', function () {
    function vigente(cambios: Record<string, unknown> = {}) {
      return {
        id: 7,
        nombre: 'Empacador',
        rol: 'empacador',
        clase: 'empleado',
        empresaId: 1,
        rolId: 3,
        rolNombre: 'Empacador',
        permisos: [...PERMISOS_POR_ROL.empacador],
        ...cambios,
      };
    }

    it('devuelve la carga leída de la base con los permisos guardados en el rol', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(vigente());

      await expect(servicio.obtenerUsuarioVigente(7, 1)).resolves.toEqual({
        sub: 7,
        nombre: 'Empacador',
        rol: 'empacador',
        empresaId: 1,
        clase: 'empleado',
        rolAsignado: { id: 3, nombre: 'Empacador', clase: 'empleado' },
        permisos: [...PERMISOS_POR_ROL.empacador],
      });
      expect(repositorioSimulado.buscarUsuarioVigente).toHaveBeenCalledWith(7, 1);
    });

    it('usa los permisos del rol, no los del rol antiguo', async function () {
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
        vigente({ rol: 'dueno', clase: 'dueno', permisos: ['reportes.ver'] }),
      );

      const sesion = await servicio.obtenerUsuarioVigente(7, 1);

      expect(sesion?.permisos).toEqual(['usuarios.gestionar', 'roles.administrar', 'reportes.ver']);
    });

    it('el desarrollador tiene todos los permisos sin rol de empresa', async function () {
      repositorioSimulado.buscarUsuarioVigente.mockResolvedValue(
        vigente({
          rol: 'desarrollador',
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
        rol: 'encargada',
        clase: 'empleado',
        empresaId: 1,
        rolId: 2,
        rolNombre: 'Encargada',
        permisos: [...PERMISOS_POR_ROL.encargada],
      });
      repositorioSimulado.buscarUsuarioPorId.mockResolvedValue({
        ...crearUsuario(true),
        correo: 'encargada@ejemplo.com',
      });

      const perfil = await servicio.obtenerPerfil(7, 1);

      expect(perfil).toEqual({
        id: 7,
        nombre: 'Encargada',
        rol: 'encargada',
        permisos: [...PERMISOS_POR_ROL.encargada],
        telefono: '3000000001',
        correo: 'encargada@ejemplo.com',
        clase: 'empleado',
        rolAsignado: { id: 2, nombre: 'Encargada', clase: 'empleado' },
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
