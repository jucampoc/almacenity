import { ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { compareSync } from 'bcryptjs';
import type { SolicitudRegistroCliente } from '@almacenity/tipos';
import { Prisma, type Usuario } from '../generated/prisma/client';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';

const TRANSACCION = { simulada: true };

function crearErrorUnico(indice: string) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
    meta: {
      driverAdapterError: {
        name: 'DriverAdapterError',
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: indice },
          table: 'usuarios',
        },
      },
      modelName: 'Usuario',
    },
  });
}

function crearUsuario(cambios: Partial<Usuario>): Usuario {
  return {
    id: 50,
    empresaId: 1,
    nombre: 'Cliente nuevo',
    telefono: '3101234567',
    correo: null,
    contrasenaHash: 'hash',
    rol: 'cliente',
    clase: 'cliente',
    rolId: 5,
    activo: true,
    creadoEn: new Date('2026-10-12T12:00:00.000Z'),
    actualizadoEn: new Date('2026-10-12T12:00:00.000Z'),
    ...cambios,
  };
}

describe('SeguridadService.registrarCliente', function () {
  let servicio: SeguridadService;
  const repositorio = {
    buscarUsuarioPorTelefonoSinEmpresa: jest.fn(),
    buscarUsuarioPorCorreoSinEmpresa: jest.fn(),
    enTransaccionDeRegistroPublico: jest.fn(),
    buscarRolCliente: jest.fn(),
    crearUsuarioEnTransaccion: jest.fn(),
    bloquearClienteSinUsuario: jest.fn(),
    enlazarCliente: jest.fn(),
    crearCliente: jest.fn(),
  };
  const jwt = { signAsync: jest.fn() };
  const solicitud: SolicitudRegistroCliente = {
    nombre: 'Cliente nuevo',
    telefono: '3101234567',
    direccion: 'Calle 1 # 2-3',
    contrasena: 'secreta-123',
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    jwt.signAsync.mockReset();
    jwt.signAsync.mockResolvedValue('token.firmado');
    repositorio.buscarUsuarioPorTelefonoSinEmpresa.mockResolvedValue(null);
    repositorio.buscarUsuarioPorCorreoSinEmpresa.mockResolvedValue(null);
    repositorio.enTransaccionDeRegistroPublico.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TRANSACCION);
    });
    repositorio.crearUsuarioEnTransaccion.mockImplementation(function (
      _tx: unknown,
      datos: Partial<Usuario>,
    ) {
      return Promise.resolve(crearUsuario(datos));
    });
    repositorio.bloquearClienteSinUsuario.mockResolvedValue(null);
    repositorio.buscarRolCliente.mockResolvedValue({
      id: 5,
      nombre: 'Cliente',
      clase: 'cliente',
      rolOrigen: 'cliente',
    });
    const modulo = await Test.createTestingModule({
      providers: [
        SeguridadService,
        { provide: SeguridadRepository, useValue: repositorio },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    servicio = modulo.get(SeguridadService);
  });

  it('crea el usuario cliente y un cliente nuevo, y devuelve la sesión', async function () {
    const respuesta = await servicio.registrarCliente({ ...solicitud, correo: ' Ana@Correo.COM ' });

    const [, datos] = repositorio.crearUsuarioEnTransaccion.mock.calls[0] as [
      unknown,
      { contrasenaHash: string },
    ];
    expect(repositorio.crearUsuarioEnTransaccion).toHaveBeenCalledWith(TRANSACCION, {
      nombre: 'Cliente nuevo',
      telefono: '3101234567',
      correo: 'ana@correo.com',
      contrasenaHash: expect.any(String) as string,
      rol: 'cliente',
      clase: 'cliente',
      rolId: 5,
    });
    expect(repositorio.buscarRolCliente).toHaveBeenCalledWith(TRANSACCION, 1);
    expect(compareSync('secreta-123', datos.contrasenaHash)).toBe(true);
    expect(repositorio.crearCliente).toHaveBeenCalledWith(TRANSACCION, {
      usuarioId: 50,
      nombre: 'Cliente nuevo',
      telefono: '3101234567',
      direccion: 'Calle 1 # 2-3',
    });
    expect(repositorio.enlazarCliente).not.toHaveBeenCalled();
    expect(jwt.signAsync).toHaveBeenCalledWith({
      sub: 50,
      nombre: 'Cliente nuevo',
      rol: 'cliente',
      empresaId: 1,
    });
    expect(respuesta).toEqual({
      tokenAcceso: 'token.firmado',
      usuario: { id: 50, nombre: 'Cliente nuevo', rol: 'cliente' },
    });
  });

  it('enlaza el cliente sin usuario más antiguo con el mismo teléfono sin sobrescribirlo', async function () {
    repositorio.bloquearClienteSinUsuario.mockResolvedValue({ id: 7 });

    await servicio.registrarCliente({ ...solicitud, telefono: '3101234567' });

    expect(repositorio.bloquearClienteSinUsuario).toHaveBeenCalledWith(TRANSACCION, '3101234567');
    expect(repositorio.enlazarCliente).toHaveBeenCalledWith(TRANSACCION, 7, 50);
    expect(repositorio.crearCliente).not.toHaveBeenCalled();
  });

  it('busca el cliente solo por los dígitos del teléfono', async function () {
    await servicio.registrarCliente({ ...solicitud, telefono: ' 310 987-6543 ' });

    expect(repositorio.bloquearClienteSinUsuario).toHaveBeenCalledWith(TRANSACCION, '3109876543');
  });

  it('crea un cliente nuevo si no hay uno activo sin usuario con ese teléfono', async function () {
    repositorio.bloquearClienteSinUsuario.mockResolvedValue(null);

    await servicio.registrarCliente(solicitud);

    expect(repositorio.enlazarCliente).not.toHaveBeenCalled();
    expect(repositorio.crearCliente).toHaveBeenCalledTimes(1);
  });

  it('responde 409 con el mensaje exacto si el teléfono ya tiene usuario', async function () {
    repositorio.buscarUsuarioPorTelefonoSinEmpresa.mockResolvedValue(
      crearUsuario({ rol: 'encargada' }),
    );

    await expect(servicio.registrarCliente(solicitud)).rejects.toThrow(
      new ConflictException('Este teléfono ya tiene una cuenta. Inicia sesión.'),
    );
    expect(repositorio.enTransaccionDeRegistroPublico).not.toHaveBeenCalled();
  });

  it('responde 409 si el correo ya está registrado', async function () {
    repositorio.buscarUsuarioPorCorreoSinEmpresa.mockResolvedValue(crearUsuario({ id: 3 }));

    await expect(
      servicio.registrarCliente({ ...solicitud, correo: 'ana@correo.com' }),
    ).rejects.toThrow(new ConflictException('El correo ya está registrado'));
    expect(repositorio.enTransaccionDeRegistroPublico).not.toHaveBeenCalled();
  });

  it.each([
    ['usuarios_telefono_key', 'Este teléfono ya tiene una cuenta. Inicia sesión.'],
    ['usuarios_correo_key', 'El correo ya está registrado'],
  ])('convierte un P2002 en %s en 409', async function (indice: string, mensaje: string) {
    repositorio.crearUsuarioEnTransaccion.mockRejectedValue(crearErrorUnico(indice));

    await expect(servicio.registrarCliente(solicitud)).rejects.toThrow(
      new ConflictException(mensaje),
    );
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('el rol siempre es cliente aunque la solicitud traiga otro', async function () {
    const conRol = { ...solicitud, rol: 'dueno' } as SolicitudRegistroCliente;

    const respuesta = await servicio.registrarCliente(conRol);

    expect(repositorio.crearUsuarioEnTransaccion).toHaveBeenCalledWith(
      TRANSACCION,
      expect.objectContaining({ rol: 'cliente' }),
    );
    expect(respuesta.usuario.rol).toBe('cliente');
  });
});
