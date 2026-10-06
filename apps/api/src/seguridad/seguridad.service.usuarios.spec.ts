import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { compareSync } from 'bcryptjs';
import type { CargaToken, Rol } from '@almacenity/tipos';
import type { Usuario } from '../generated/prisma/client';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';

const DUENO_ACTUAL: CargaToken = { sub: 1, nombre: 'Dueño', rol: 'dueno' };

function crearUsuario(id: number, rol: Rol, cambios: Partial<Usuario> = {}): Usuario {
  return {
    id,
    nombre: `Usuario ${id}`,
    telefono: `30000000${id}`,
    correo: null,
    contrasenaHash: 'hash-guardado',
    rol,
    activo: true,
    creadoEn: new Date('2026-10-01T12:00:00.000Z'),
    actualizadoEn: new Date('2026-10-01T12:00:00.000Z'),
    ...cambios,
  };
}

describe('SeguridadService (usuarios)', function () {
  let servicio: SeguridadService;
  const repositorio = {
    buscarUsuarioPorTelefono: jest.fn(),
    buscarUsuarioPorCorreo: jest.fn(),
    buscarUsuarioPorId: jest.fn(),
    listarUsuarios: jest.fn(),
    crearUsuario: jest.fn(),
    crearUsuarioCliente: jest.fn(),
    actualizarUsuario: jest.fn(),
    actualizarContrasena: jest.fn(),
    contarDuenosActivos: jest.fn(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarUsuarioPorTelefono.mockResolvedValue(null);
    repositorio.buscarUsuarioPorCorreo.mockResolvedValue(null);
    repositorio.crearUsuario.mockImplementation(function (datos: Partial<Usuario>) {
      return Promise.resolve(crearUsuario(10, datos.rol as Rol, datos));
    });
    repositorio.crearUsuarioCliente.mockImplementation(function (datos: Partial<Usuario>) {
      return Promise.resolve(crearUsuario(11, 'cliente', datos));
    });
    repositorio.actualizarUsuario.mockImplementation(function (
      id: number,
      cambios: Partial<Usuario>,
    ) {
      return Promise.resolve(crearUsuario(id, cambios.rol ?? 'encargada', cambios));
    });
    const modulo = await Test.createTestingModule({
      providers: [
        SeguridadService,
        { provide: SeguridadRepository, useValue: repositorio },
        { provide: JwtService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(SeguridadService);
  });

  describe('listarUsuarios', function () {
    it('devuelve resúmenes sin contrasenaHash', async function () {
      repositorio.listarUsuarios.mockResolvedValue([crearUsuario(2, 'encargada')]);

      const usuarios = await servicio.listarUsuarios({ rol: 'encargada' });

      expect(repositorio.listarUsuarios).toHaveBeenCalledWith({ rol: 'encargada' });
      expect(usuarios).toEqual([
        {
          id: 2,
          nombre: 'Usuario 2',
          telefono: '300000002',
          correo: null,
          rol: 'encargada',
          activo: true,
          creadoEn: '2026-10-01T12:00:00.000Z',
        },
      ]);
      expect(JSON.stringify(usuarios)).not.toContain('contrasena');
    });
  });

  describe('crearUsuario', function () {
    const solicitud = {
      nombre: 'Nuevo',
      telefono: '3990000001',
      contrasena: 'clave-segura',
      rol: 'empacador' as const,
    };

    it('rechaza un teléfono ya registrado', async function () {
      repositorio.buscarUsuarioPorTelefono.mockResolvedValue(crearUsuario(5, 'cliente'));

      await expect(servicio.crearUsuario(solicitud)).rejects.toThrow(
        new ConflictException('El teléfono ya está registrado'),
      );
      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
    });

    it('rechaza un correo ya registrado', async function () {
      repositorio.buscarUsuarioPorCorreo.mockResolvedValue(crearUsuario(5, 'cliente'));

      await expect(
        servicio.crearUsuario({ ...solicitud, correo: 'repetido@almacenity.co' }),
      ).rejects.toThrow(new ConflictException('El correo ya está registrado'));
    });

    it('guarda la contraseña con bcrypt de costo 10 y no la devuelve', async function () {
      const usuario = await servicio.crearUsuario(solicitud);

      const [datos] = repositorio.crearUsuario.mock.calls[0] as [{ contrasenaHash: string }];
      expect(datos.contrasenaHash).toMatch(/^\$2[aby]\$10\$/);
      expect(compareSync('clave-segura', datos.contrasenaHash)).toBe(true);
      expect(usuario).toMatchObject({ telefono: '3990000001', rol: 'empacador', correo: null });
      expect(JSON.stringify(usuario)).not.toContain('contrasena');
    });

    it('crea el cliente con su dirección en la transacción del repositorio', async function () {
      await servicio.crearUsuario({ ...solicitud, rol: 'cliente', direccion: 'Calle 5 # 3-2' });

      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
      expect(repositorio.crearUsuarioCliente).toHaveBeenCalledWith(
        expect.objectContaining({ rol: 'cliente', telefono: '3990000001' }),
        'Calle 5 # 3-2',
      );
    });
  });

  describe('actualizarUsuario', function () {
    it('responde 404 si el usuario no existe', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(null);

      await expect(servicio.actualizarUsuario(99, { nombre: 'X' }, DUENO_ACTUAL)).rejects.toThrow(
        new NotFoundException('El usuario no existe'),
      );
    });

    it('impide que el dueño se desactive a sí mismo', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(1, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(3);

      await expect(servicio.actualizarUsuario(1, { activo: false }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException('No puedes desactivar tu propio usuario'),
      );
    });

    it('impide que el dueño se quite el rol de dueño', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(1, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(3);

      await expect(
        servicio.actualizarUsuario(1, { rol: 'encargada' }, DUENO_ACTUAL),
      ).rejects.toThrow(new BadRequestException('No puedes quitarte el rol de dueño'));
    });

    it('impide desactivar al último dueño activo', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(1);

      await expect(servicio.actualizarUsuario(2, { activo: false }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException('Debe quedar al menos un dueño activo'),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('impide cambiar el rol del último dueño activo', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(1);

      await expect(
        servicio.actualizarUsuario(2, { rol: 'encargada' }, DUENO_ACTUAL),
      ).rejects.toThrow(new BadRequestException('Debe quedar al menos un dueño activo'));
    });

    it('permite desactivar a otro dueño si quedan más dueños activos', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(2);

      await servicio.actualizarUsuario(2, { activo: false }, DUENO_ACTUAL);

      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(2, {
        nombre: undefined,
        correo: undefined,
        rol: undefined,
        activo: false,
      });
    });

    it('rechaza un correo que pertenece a otro usuario', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));
      repositorio.buscarUsuarioPorCorreo.mockResolvedValue(crearUsuario(4, 'cliente'));

      await expect(
        servicio.actualizarUsuario(3, { correo: 'otro@almacenity.co' }, DUENO_ACTUAL),
      ).rejects.toThrow(new ConflictException('El correo ya está registrado'));
    });

    it('acepta conservar el propio correo y borrarlo con null', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));
      repositorio.buscarUsuarioPorCorreo.mockResolvedValue(crearUsuario(3, 'encargada'));

      await servicio.actualizarUsuario(3, { correo: 'propio@almacenity.co' }, DUENO_ACTUAL);
      const usuario = await servicio.actualizarUsuario(3, { correo: null }, DUENO_ACTUAL);

      expect(usuario.correo).toBeNull();
      expect(JSON.stringify(usuario)).not.toContain('contrasena');
    });
  });

  describe('restablecerContrasena', function () {
    it('responde 404 si el usuario no existe', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(null);

      await expect(
        servicio.restablecerContrasena(99, { contrasena: 'nueva-clave' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('guarda la nueva contraseña con bcrypt', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      await servicio.restablecerContrasena(3, { contrasena: 'nueva-clave' });

      const [id, contrasenaHash] = repositorio.actualizarContrasena.mock.calls[0] as [
        number,
        string,
      ];
      expect(id).toBe(3);
      expect(compareSync('nueva-clave', contrasenaHash)).toBe(true);
    });
  });
});
