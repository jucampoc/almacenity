import { UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { hashSync } from 'bcryptjs';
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
    buscarUsuarioPorTelefono: jest.fn(),
    buscarUsuarioPorId: jest.fn(),
  };
  const jwtSimulado = { signAsync: jest.fn() };

  beforeEach(async function () {
    repositorioSimulado.buscarUsuarioPorTelefono.mockReset();
    repositorioSimulado.buscarUsuarioPorId.mockReset();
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
    repositorioSimulado.buscarUsuarioPorTelefono.mockResolvedValue(crearUsuario(true));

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
    repositorioSimulado.buscarUsuarioPorTelefono.mockResolvedValue(null);

    await expect(
      servicio.iniciarSesion({ telefono: '3999999999', contrasena: CONTRASENA }),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it('rechaza un usuario inactivo', async function () {
    repositorioSimulado.buscarUsuarioPorTelefono.mockResolvedValue(crearUsuario(false));

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: CONTRASENA }),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  it('rechaza una contraseña incorrecta', async function () {
    repositorioSimulado.buscarUsuarioPorTelefono.mockResolvedValue(crearUsuario(true));

    await expect(
      servicio.iniciarSesion({ telefono: '3000000001', contrasena: 'otra-clave' }),
    ).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    expect(jwtSimulado.signAsync).not.toHaveBeenCalled();
  });

  describe('obtenerPerfil', function () {
    it('devuelve el perfil sin contrasenaHash para un usuario activo', async function () {
      repositorioSimulado.buscarUsuarioPorId.mockResolvedValue(crearUsuario(true));

      const perfil = await servicio.obtenerPerfil(7);

      expect(perfil).toEqual({ id: 7, nombre: 'Encargada', rol: 'encargada' });
      expect(repositorioSimulado.buscarUsuarioPorId).toHaveBeenCalledWith(7);
    });

    it('responde 401 si el usuario no existe', async function () {
      repositorioSimulado.buscarUsuarioPorId.mockResolvedValue(null);

      await expect(servicio.obtenerPerfil(99)).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('responde 401 si el usuario está inactivo', async function () {
      repositorioSimulado.buscarUsuarioPorId.mockResolvedValue(crearUsuario(false));

      await expect(servicio.obtenerPerfil(7)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
