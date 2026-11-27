import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { compareSync } from 'bcryptjs';
import type { CargaToken, Rol } from '@almacenity/tipos';
import { Prisma, type Usuario } from '../generated/prisma/client';
import { PermisosService } from './permisos/permisos.service';
import { SeguridadRepository } from './seguridad.repository';
import {
  MENSAJE_DESARROLLADOR_PLATAFORMA,
  MENSAJE_SOLO_DESARROLLADOR,
  MENSAJE_ULTIMO_DESARROLLADOR,
  SeguridadService,
} from './seguridad.service';

const DUENO_ACTUAL: CargaToken = { sub: 1, nombre: 'Dueño', rol: 'dueno', empresaId: 1 };
const DESARROLLADOR_ACTUAL: CargaToken = {
  sub: 5,
  nombre: 'Desarrollador',
  rol: 'desarrollador',
  empresaId: 1,
};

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

function crearUsuario(id: number, rol: Rol, cambios: Partial<Usuario> = {}): Usuario {
  return {
    id,
    empresaId: 1,
    nombre: `Usuario ${id}`,
    telefono: `30000000${id}`,
    correo: null,
    contrasenaHash: 'hash-guardado',
    rol,
    clase:
      rol === 'desarrollador'
        ? 'desarrollador'
        : rol === 'dueno' || rol === 'cliente'
          ? rol
          : 'empleado',
    rolId: rol === 'desarrollador' ? null : 1,
    activo: true,
    creadoEn: new Date('2026-10-01T12:00:00.000Z'),
    actualizadoEn: new Date('2026-10-01T12:00:00.000Z'),
    ...cambios,
  };
}

const EMPRESA_DEL_USUARIO = 4;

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
    contarDesarrolladoresActivos: jest.fn(),
    enTransaccion: jest.fn(),
    buscarEmpresaDeUsuario: jest.fn(),
    bloquearDuenosActivos: jest.fn(),
    bloquearDesarrolladoresActivos: jest.fn(),
  };
  const TX = { soy: 'transaccion' };
  const orden: string[] = [];
  const permisosSimulado = {
    bloquearUsuario: jest.fn(),
    limpiarAjustesPorCambioDeRol: jest.fn(),
  };

  beforeEach(async function () {
    orden.length = 0;
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    Object.values(permisosSimulado).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.buscarEmpresaDeUsuario.mockResolvedValue(EMPRESA_DEL_USUARIO);
    repositorio.bloquearDesarrolladoresActivos.mockImplementation(function () {
      orden.push('desarrolladores');
      return Promise.resolve();
    });
    repositorio.bloquearDuenosActivos.mockImplementation(function () {
      orden.push('roles');
      return Promise.resolve();
    });
    permisosSimulado.bloquearUsuario.mockImplementation(function (_tx: unknown, id: number) {
      orden.push('bloquear');
      return repositorio.buscarUsuarioPorId(id) as Promise<Usuario | null>;
    });
    permisosSimulado.limpiarAjustesPorCambioDeRol.mockImplementation(function () {
      orden.push('limpiar');
      return Promise.resolve([]);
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
        { provide: PermisosService, useValue: permisosSimulado },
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

  describe('obtenerUsuario', function () {
    it('devuelve el resumen sin contrasenaHash', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'encargada'));

      const usuario = await servicio.obtenerUsuario(2);

      expect(usuario).toMatchObject({
        id: 2,
        rol: 'encargada',
        creadoEn: '2026-10-01T12:00:00.000Z',
      });
      expect(JSON.stringify(usuario)).not.toContain('contrasena');
    });

    it('responde 404 si el usuario no existe', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(null);

      await expect(servicio.obtenerUsuario(99)).rejects.toThrow(
        new NotFoundException('El usuario no existe'),
      );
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

      await expect(servicio.crearUsuario(solicitud, DUENO_ACTUAL)).rejects.toThrow(
        new ConflictException('El teléfono ya está registrado'),
      );
      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
    });

    it('rechaza un correo ya registrado', async function () {
      repositorio.buscarUsuarioPorCorreo.mockResolvedValue(crearUsuario(5, 'cliente'));

      await expect(
        servicio.crearUsuario({ ...solicitud, correo: 'repetido@almacenity.co' }, DUENO_ACTUAL),
      ).rejects.toThrow(new ConflictException('El correo ya está registrado'));
    });

    it('guarda la contraseña con bcrypt de costo 10 y no la devuelve', async function () {
      const usuario = await servicio.crearUsuario(solicitud, DUENO_ACTUAL);

      const [datos] = repositorio.crearUsuario.mock.calls[0] as [{ contrasenaHash: string }];
      expect(datos.contrasenaHash).toMatch(/^\$2[aby]\$10\$/);
      expect(compareSync('clave-segura', datos.contrasenaHash)).toBe(true);
      expect(usuario).toMatchObject({ telefono: '3990000001', rol: 'empacador', correo: null });
      expect(JSON.stringify(usuario)).not.toContain('contrasena');
    });

    it('crea el cliente con su dirección en la transacción del repositorio', async function () {
      await servicio.crearUsuario(
        { ...solicitud, rol: 'cliente', direccion: 'Calle 5 # 3-2' },
        DUENO_ACTUAL,
      );

      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
      expect(repositorio.crearUsuarioCliente).toHaveBeenCalledWith(
        expect.objectContaining({ rol: 'cliente', telefono: '3990000001' }),
        'Calle 5 # 3-2',
      );
    });
  });

  describe('crearUsuario: correo y conflictos simultáneos', function () {
    const solicitud = {
      nombre: 'Nuevo',
      telefono: '3990000001',
      contrasena: 'clave-segura',
      rol: 'empacador' as const,
    };

    it('normaliza el correo antes de verificarlo y guardarlo', async function () {
      const usuario = await servicio.crearUsuario(
        {
          ...solicitud,
          correo: '  Prueba@Correo.COM ',
        },
        DUENO_ACTUAL,
      );

      expect(repositorio.buscarUsuarioPorCorreo).toHaveBeenCalledWith(
        'prueba@correo.com',
        undefined,
      );
      expect(repositorio.crearUsuario).toHaveBeenCalledWith(
        expect.objectContaining({ correo: 'prueba@correo.com' }),
      );
      expect(usuario.correo).toBe('prueba@correo.com');
    });

    it.each([
      ['usuarios_telefono_key', 'El teléfono ya está registrado'],
      ['usuarios_correo_key', 'El correo ya está registrado'],
    ])('convierte un P2002 en %s en 409', async function (indice: string, mensaje: string) {
      repositorio.crearUsuario.mockRejectedValue(crearErrorUnico(indice));

      await expect(servicio.crearUsuario(solicitud, DUENO_ACTUAL)).rejects.toThrow(
        new ConflictException(mensaje),
      );
    });

    it('relanza cualquier otro error tal cual', async function () {
      const otroError = new Error('falla de conexión');
      repositorio.crearUsuario.mockRejectedValue(otroError);

      await expect(servicio.crearUsuario(solicitud, DUENO_ACTUAL)).rejects.toBe(otroError);
    });
  });

  describe('actualizarUsuario: roles de cliente y correo', function () {
    it('rechaza cambiar un cliente a un rol de empleado', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(5, 'cliente'));

      await expect(
        servicio.actualizarUsuario(5, { rol: 'encargada' }, DUENO_ACTUAL),
      ).rejects.toThrow(
        new BadRequestException(
          'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
        ),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('rechaza convertir a un empleado en cliente', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      await expect(servicio.actualizarUsuario(3, { rol: 'cliente' }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException(
          'Un empleado no puede convertirse en cliente. Crea un usuario nuevo.',
        ),
      );
    });

    it.each(['cliente', 'encargada'] as const)(
      'permite enviar el mismo rol %s que ya tiene',
      async function (rol) {
        repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(5, rol));

        await servicio.actualizarUsuario(5, { rol, nombre: 'Nuevo nombre' }, DUENO_ACTUAL);

        expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
          5,
          expect.objectContaining({ rol, nombre: 'Nuevo nombre' }),
          TX,
        );
      },
    );

    it('normaliza el correo al actualizar', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      await servicio.actualizarUsuario(3, { correo: ' Otro@Correo.Co' }, DUENO_ACTUAL);

      expect(repositorio.buscarUsuarioPorCorreo).toHaveBeenCalledWith('otro@correo.co', TX);
      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
        3,
        expect.objectContaining({ correo: 'otro@correo.co' }),
        TX,
      );
    });

    it('convierte un P2002 del correo al actualizar en 409', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));
      repositorio.actualizarUsuario.mockRejectedValue(crearErrorUnico('usuarios_correo_key'));

      await expect(
        servicio.actualizarUsuario(3, { correo: 'otro@correo.co' }, DUENO_ACTUAL),
      ).rejects.toThrow(new ConflictException('El correo ya está registrado'));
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

      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
        2,
        {
          nombre: undefined,
          correo: undefined,
          rol: undefined,
          activo: false,
        },
        TX,
      );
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
        servicio.restablecerContrasena(99, { contrasena: 'nueva-clave' }, DUENO_ACTUAL),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('guarda la nueva contraseña con bcrypt', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      await servicio.restablecerContrasena(3, { contrasena: 'nueva-clave' }, DUENO_ACTUAL);

      const [id, contrasenaHash] = repositorio.actualizarContrasena.mock.calls[0] as [
        number,
        string,
      ];
      expect(id).toBe(3);
      expect(compareSync('nueva-clave', contrasenaHash)).toBe(true);
    });
  });

  describe('usuarios desarrolladores', function () {
    const ERROR_SOLO_DESARROLLADOR = new ForbiddenException(MENSAJE_SOLO_DESARROLLADOR);
    const NUEVO_DESARROLLADOR = {
      nombre: 'Nuevo',
      telefono: '3000000099',
      contrasena: 'clave-segura-1',
      rol: 'desarrollador' as const,
    };

    it('el dueño no puede crear un desarrollador', async function () {
      await expect(servicio.crearUsuario(NUEVO_DESARROLLADOR, DUENO_ACTUAL)).rejects.toThrow(
        ERROR_SOLO_DESARROLLADOR,
      );
      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
    });

    it('nadie crea un desarrollador desde la empresa, tampoco otro desarrollador', async function () {
      await expect(
        servicio.crearUsuario(NUEVO_DESARROLLADOR, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA));
      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
    });

    it('el dueño no puede editar, desactivar ni restablecer la contraseña de un desarrollador', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(6, 'desarrollador'));
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(3);

      await expect(servicio.actualizarUsuario(6, { nombre: 'X' }, DUENO_ACTUAL)).rejects.toThrow(
        ERROR_SOLO_DESARROLLADOR,
      );
      await expect(servicio.actualizarUsuario(6, { activo: false }, DUENO_ACTUAL)).rejects.toThrow(
        ERROR_SOLO_DESARROLLADOR,
      );
      await expect(
        servicio.restablecerContrasena(6, { contrasena: 'nueva-clave' }, DUENO_ACTUAL),
      ).rejects.toThrow(ERROR_SOLO_DESARROLLADOR);
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
      expect(repositorio.actualizarContrasena).not.toHaveBeenCalled();
    });

    it('el dueño no puede asignar el rol desarrollador', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      await expect(
        servicio.actualizarUsuario(3, { rol: 'desarrollador' }, DUENO_ACTUAL),
      ).rejects.toThrow(ERROR_SOLO_DESARROLLADOR);
    });

    it('el desarrollador no asigna el rol desarrollador, pero sí edita a otro desarrollador', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));
      await expect(
        servicio.actualizarUsuario(3, { rol: 'desarrollador' }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA));

      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(6, 'desarrollador'));
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(2);
      await servicio.actualizarUsuario(6, { activo: false }, DESARROLLADOR_ACTUAL);

      expect(repositorio.actualizarUsuario).toHaveBeenCalledTimes(1);
    });

    it('impide desactivar o cambiar el rol del último desarrollador activo', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(6, 'desarrollador'));
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(1);

      await expect(
        servicio.actualizarUsuario(6, { activo: false }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new BadRequestException(MENSAJE_ULTIMO_DESARROLLADOR));
      await expect(
        servicio.actualizarUsuario(6, { rol: 'encargada' }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA));
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('impide que el desarrollador se quite su propio rol: la clase la retira la plataforma', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(5, 'desarrollador'));
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(3);

      await expect(
        servicio.actualizarUsuario(5, { rol: 'dueno' }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA));
    });

    it('el último dueño activo sigue protegido también frente al desarrollador', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(1);

      await expect(
        servicio.actualizarUsuario(2, { activo: false }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new BadRequestException('Debe quedar al menos un dueño activo'));
    });
  });

  describe('cambio de rol y limpieza de permisos', function () {
    function prepararCambio(rolActual: Rol) {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, rolActual));
      permisosSimulado.bloquearUsuario.mockImplementation(function () {
        orden.push('bloquear');
        return Promise.resolve({ id: 3, rol: rolActual, activo: true });
      });
      repositorio.actualizarUsuario.mockImplementation(function (
        id: number,
        cambios: Partial<Usuario>,
      ) {
        orden.push('actualizar');
        return Promise.resolve(crearUsuario(id, cambios.rol ?? rolActual, cambios));
      });
    }

    it('bloquea, cambia el rol y limpia los ajustes en la misma transacción con el autor', async function () {
      prepararCambio('encargada');

      await servicio.actualizarUsuario(3, { rol: 'empacador' }, DESARROLLADOR_ACTUAL);

      expect(repositorio.enTransaccion).toHaveBeenCalledTimes(1);
      expect(orden).toEqual(['roles', 'bloquear', 'actualizar', 'limpiar']);
      expect(permisosSimulado.bloquearUsuario).toHaveBeenCalledWith(TX, 3);
      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
        3,
        { nombre: undefined, correo: undefined, rol: 'empacador', activo: undefined },
        TX,
      );
      expect(permisosSimulado.limpiarAjustesPorCambioDeRol).toHaveBeenCalledWith(
        TX,
        3,
        'empacador',
        DESARROLLADOR_ACTUAL.sub,
      );
    });

    it('el autor del historial es quien hizo el cambio de rol', async function () {
      prepararCambio('encargada');

      await servicio.actualizarUsuario(3, { rol: 'distribuidor' }, DUENO_ACTUAL);

      expect(permisosSimulado.limpiarAjustesPorCambioDeRol).toHaveBeenCalledWith(
        TX,
        3,
        'distribuidor',
        DUENO_ACTUAL.sub,
      );
    });

    it('cambiar a desarrollador se rechaza sin actualizar ni limpiar', async function () {
      prepararCambio('encargada');

      await expect(
        servicio.actualizarUsuario(3, { rol: 'desarrollador' }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA));

      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
      expect(permisosSimulado.limpiarAjustesPorCambioDeRol).not.toHaveBeenCalled();
    });

    it('una edición sin rol ni estado bloquea solo la fila y no limpia', async function () {
      prepararCambio('encargada');

      await servicio.actualizarUsuario(3, { nombre: 'Nuevo nombre' }, DESARROLLADOR_ACTUAL);

      expect(orden).toEqual(['bloquear', 'actualizar']);
      expect(permisosSimulado.limpiarAjustesPorCambioDeRol).not.toHaveBeenCalled();
    });

    it('con el mismo rol no limpia', async function () {
      prepararCambio('encargada');

      await servicio.actualizarUsuario(3, { rol: 'encargada' }, DESARROLLADOR_ACTUAL);

      expect(orden).toEqual(['roles', 'bloquear', 'actualizar']);
      expect(permisosSimulado.limpiarAjustesPorCambioDeRol).not.toHaveBeenCalled();
    });

    it('si el rol bloqueado ya es el nuevo, no limpia', async function () {
      prepararCambio('encargada');
      permisosSimulado.bloquearUsuario.mockResolvedValue({ id: 3, rol: 'empacador', activo: true });

      await servicio.actualizarUsuario(3, { rol: 'empacador' }, DESARROLLADOR_ACTUAL);

      expect(permisosSimulado.limpiarAjustesPorCambioDeRol).not.toHaveBeenCalled();
    });

    it('un error al limpiar propaga el fallo de la transacción que también cambió el rol', async function () {
      prepararCambio('encargada');
      permisosSimulado.limpiarAjustesPorCambioDeRol.mockRejectedValue(new Error('fallo'));

      await expect(
        servicio.actualizarUsuario(3, { rol: 'empacador' }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow('fallo');
      expect(orden).toEqual(['roles', 'bloquear', 'actualizar']);
      expect(repositorio.enTransaccion).toHaveBeenCalledTimes(1);
    });
  });

  describe('validaciones bajo bloqueo', function () {
    function bloqueado(rol: Rol, activo = true, id = 3) {
      permisosSimulado.bloquearUsuario.mockImplementation(function () {
        orden.push('bloquear');
        return Promise.resolve({ id, rol, activo });
      });
    }

    it('usa el rol leído bajo bloqueo y no una lectura previa', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));
      bloqueado('desarrollador');

      await expect(
        servicio.actualizarUsuario(3, { rol: 'empacador' }, DUENO_ACTUAL),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_SOLO_DESARROLLADOR));
      expect(repositorio.buscarUsuarioPorId).not.toHaveBeenCalled();
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
      expect(permisosSimulado.limpiarAjustesPorCambioDeRol).not.toHaveBeenCalled();
    });

    it('revalida la restricción de clientes con el rol bloqueado', async function () {
      bloqueado('cliente');

      await expect(
        servicio.actualizarUsuario(3, { rol: 'encargada' }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(
        new BadRequestException(
          'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
        ),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('revalida la autoedición con el rol bloqueado', async function () {
      bloqueado('dueno', true, 1);

      await expect(
        servicio.actualizarUsuario(1, { rol: 'encargada' }, DUENO_ACTUAL),
      ).rejects.toThrow(new BadRequestException('No puedes quitarte el rol de dueño'));
    });

    it('toma el bloqueo de roles activos antes de la fila y cuenta dentro de la transacción', async function () {
      bloqueado('dueno');
      repositorio.contarDuenosActivos.mockImplementation(function () {
        orden.push('contar');
        return Promise.resolve(1);
      });

      await expect(
        servicio.actualizarUsuario(3, { activo: false }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new BadRequestException('Debe quedar al menos un dueño activo'));
      expect(orden).toEqual(['roles', 'bloquear', 'contar']);
      expect(repositorio.bloquearDuenosActivos).toHaveBeenCalledWith(TX, EMPRESA_DEL_USUARIO);
      expect(repositorio.contarDuenosActivos).toHaveBeenCalledWith(EMPRESA_DEL_USUARIO, TX);
      expect(repositorio.bloquearDesarrolladoresActivos).not.toHaveBeenCalled();
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('cuenta los desarrolladores dentro de la transacción', async function () {
      bloqueado('desarrollador');
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(1);

      await expect(
        servicio.actualizarUsuario(3, { activo: false }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new BadRequestException(MENSAJE_ULTIMO_DESARROLLADOR));
      expect(repositorio.contarDesarrolladoresActivos).toHaveBeenCalledWith(TX);
      expect(orden).toEqual(['roles', 'bloquear', 'desarrolladores']);
    });

    it('un dueño que ya está inactivo no cuenta como último activo', async function () {
      bloqueado('dueno', false);

      await servicio.actualizarUsuario(3, { rol: 'encargada' }, DESARROLLADOR_ACTUAL);

      expect(repositorio.contarDuenosActivos).not.toHaveBeenCalled();
      expect(repositorio.actualizarUsuario).toHaveBeenCalledTimes(1);
    });

    it('responde 404 si la fila bloqueada no existe', async function () {
      permisosSimulado.bloquearUsuario.mockResolvedValue(null);

      await expect(
        servicio.actualizarUsuario(3, { rol: 'encargada' }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new NotFoundException('El usuario no existe'));
    });
  });
});
