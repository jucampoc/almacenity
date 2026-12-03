import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { compareSync } from 'bcryptjs';
import type { ClaseUsuario, RolPredeterminado } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { MENSAJE_ROL_DE_DESARROLLADOR, MENSAJE_SOLO_ADMINISTRACION } from './administracion';
import { MENSAJE_ROL_INEXISTENTE } from './roles/roles.service';
import {
  SeguridadRepository,
  type RolParaAsignar,
  type UsuarioConRol,
} from './seguridad.repository';
import {
  MENSAJE_ROL_OBLIGATORIO,
  MENSAJE_SOLO_DESARROLLADOR,
  MENSAJE_ULTIMO_DESARROLLADOR,
  SeguridadService,
} from './seguridad.service';
import { IngresosMfaService } from './mfa/ingresos-mfa.service';

type Rol = RolPredeterminado | 'desarrollador';

const CLASE: Record<Rol, ClaseUsuario> = {
  desarrollador: 'desarrollador',
  dueno: 'dueno',
  encargada: 'empleado',
  empacador: 'empleado',
  distribuidor: 'empleado',
  cliente: 'cliente',
  empleado: 'empleado',
  administrador_tienda: 'empleado',
};

function actor(sub: number, rol: Rol): UsuarioAutenticado {
  return {
    sub,
    nombre: `Actor ${sub}`,
    empresaId: 1,
    clase: CLASE[rol],
    rolAsignado: null,
    permisos: [],
  };
}

const DUENO_ACTUAL = actor(1, 'dueno');
const DESARROLLADOR_ACTUAL = actor(5, 'desarrollador');
const ENCARGADA_ACTUAL = actor(2, 'encargada');

const ROLES_PREDETERMINADOS: Record<string, RolParaAsignar> = {
  dueno: { id: 11, nombre: 'Dueño', clase: 'dueno' },
  encargada: { id: 12, nombre: 'Encargada', clase: 'empleado' },
  empacador: { id: 13, nombre: 'Empacador', clase: 'empleado' },
  distribuidor: { id: 14, nombre: 'Distribuidor', clase: 'empleado' },
  cliente: { id: 15, nombre: 'Cliente', clase: 'cliente' },
};
const ROL_PERSONALIZADO: RolParaAsignar = {
  id: 20,
  nombre: 'Bodega nocturna',
  clase: 'empleado',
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

function crearUsuario(id: number, rol: Rol, cambios: Partial<UsuarioConRol> = {}): UsuarioConRol {
  const clase = cambios.clase ?? CLASE[rol];
  const rolId = cambios.rolId !== undefined ? cambios.rolId : clase === 'desarrollador' ? null : 12;
  return {
    id,
    empresaId: 1,
    nombre: `Usuario ${id}`,
    telefono: `30000000${id}`,
    correo: null,
    correoVerificadoEn: null,
    versionCredencial: 1,
    contrasenaHash: 'hash-guardado',
    activo: true,
    creadoEn: new Date('2026-10-01T12:00:00.000Z'),
    actualizadoEn: new Date('2026-10-01T12:00:00.000Z'),
    ...cambios,
    clase,
    rolId,
    rolAsignado: rolId === null ? null : { id: rolId, nombre: `Rol ${rolId}`, clase },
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
    crearClienteDeUsuario: jest.fn(),
    actualizarUsuario: jest.fn(),
    actualizarContrasena: jest.fn(),
    contarDuenosActivos: jest.fn(),
    contarDesarrolladoresActivos: jest.fn(),
    enTransaccion: jest.fn(),
    buscarEmpresaDeUsuario: jest.fn(),
    bloquearDuenosActivos: jest.fn(),
    bloquearDesarrolladoresActivos: jest.fn(),
    bloquearUsuarioParaCambio: jest.fn(),
    buscarRolParaAsignar: jest.fn(),
  };
  const TX = { soy: 'transaccion' };
  const orden: string[] = [];

  function bloqueado(rol: Rol, activo = true, id = 3) {
    repositorio.bloquearUsuarioParaCambio.mockImplementation(function () {
      orden.push('bloquear');
      return Promise.resolve({
        id,
        clase: CLASE[rol],
        rolId: rol === 'desarrollador' ? null : 12,
        activo,
      });
    });
  }

  beforeEach(async function () {
    orden.length = 0;
    Object.values(repositorio).forEach(function (simulado) {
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
    repositorio.bloquearUsuarioParaCambio.mockImplementation(async function (
      _tx: unknown,
      id: number,
    ) {
      orden.push('bloquear');
      const usuario = (await repositorio.buscarUsuarioPorId(id)) as UsuarioConRol | null;
      return usuario
        ? {
            id: usuario.id,
            clase: usuario.clase,
            rolId: usuario.rolId,
            activo: usuario.activo,
          }
        : null;
    });
    repositorio.buscarRolParaAsignar.mockImplementation(function (_tx: unknown, id: number) {
      return Promise.resolve(
        [...Object.values(ROLES_PREDETERMINADOS), ROL_PERSONALIZADO].find(function (rol) {
          return rol.id === id;
        }) ?? null,
      );
    });
    repositorio.buscarUsuarioPorTelefono.mockResolvedValue(null);
    repositorio.buscarUsuarioPorCorreo.mockResolvedValue(null);
    repositorio.crearUsuario.mockImplementation(function (
      _tx: unknown,
      datos: Partial<UsuarioConRol>,
    ) {
      return Promise.resolve(crearUsuario(10, 'encargada', datos));
    });
    repositorio.actualizarUsuario.mockImplementation(function (
      id: number,
      cambios: Partial<UsuarioConRol>,
    ) {
      return Promise.resolve(crearUsuario(id, 'encargada', cambios));
    });
    const modulo = await Test.createTestingModule({
      providers: [
        SeguridadService,
        { provide: SeguridadRepository, useValue: repositorio },
        { provide: JwtService, useValue: {} },
        { provide: IngresosMfaService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(SeguridadService);
  });

  describe('listarUsuarios', function () {
    it('devuelve resúmenes con su clase y su rol, sin contrasenaHash', async function () {
      repositorio.listarUsuarios.mockResolvedValue([crearUsuario(2, 'encargada')]);

      const usuarios = await servicio.listarUsuarios({ rolId: 12 });

      expect(repositorio.listarUsuarios).toHaveBeenCalledWith({ rolId: 12 });
      expect(usuarios).toEqual([
        {
          id: 2,
          nombre: 'Usuario 2',
          telefono: '300000002',
          correo: null,
          clase: 'empleado',
          rolAsignado: { id: 12, nombre: 'Rol 12', clase: 'empleado' },
          activo: true,
          creadoEn: '2026-10-01T12:00:00.000Z',
        },
      ]);
      expect(JSON.stringify(usuarios)).not.toContain('contrasena');
    });
  });

  describe('obtenerUsuario', function () {
    it('devuelve el resumen sin contrasenaHash', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(4, 'cliente'));

      const usuario = await servicio.obtenerUsuario(4);

      expect(usuario).toMatchObject({ id: 4, clase: 'cliente' });
      expect(usuario).not.toHaveProperty('rol');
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
      rolId: 13,
    };
    const sinRol = {
      nombre: 'Nuevo',
      telefono: '3990000001',
      contrasena: 'clave-segura',
    } as typeof solicitud;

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

      const [, datos] = repositorio.crearUsuario.mock.calls[0] as [
        unknown,
        { contrasenaHash: string },
      ];
      expect(datos.contrasenaHash).toMatch(/^\$2[aby]\$10\$/);
      expect(compareSync('clave-segura', datos.contrasenaHash)).toBe(true);
      expect(usuario).toMatchObject({ telefono: '3990000001', correo: null });
      expect(JSON.stringify(usuario)).not.toContain('contrasena');
    });

    it('con el rolId de un rol predeterminado guarda solo su clase y su rolId', async function () {
      await servicio.crearUsuario(solicitud, DUENO_ACTUAL);

      expect(repositorio.crearUsuario).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ clase: 'empleado', rolId: 13 }),
      );
      const [, datos] = repositorio.crearUsuario.mock.calls[0] as [unknown, object];
      expect(datos).not.toHaveProperty('rol');
    });

    it('con rolId asigna ese rol de la empresa y su clase', async function () {
      const usuario = await servicio.crearUsuario({ ...sinRol, rolId: 20 }, DUENO_ACTUAL);

      expect(repositorio.buscarRolParaAsignar).toHaveBeenCalledWith(TX, 20);
      expect(repositorio.crearUsuario).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ clase: 'empleado', rolId: 20 }),
      );
      expect(usuario.rolAsignado).toEqual({ id: 20, nombre: 'Rol 20', clase: 'empleado' });
    });

    it('un rolId inexistente o de otra empresa responde 400 sin crear nada', async function () {
      await expect(servicio.crearUsuario({ ...sinRol, rolId: 99 }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException(MENSAJE_ROL_INEXISTENTE),
      );
      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
    });

    it('sin rolId responde 400', async function () {
      await expect(servicio.crearUsuario(sinRol, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException(MENSAJE_ROL_OBLIGATORIO),
      );
    });

    it('la encargada no crea usuarios, aunque tenga el permiso', async function () {
      await expect(
        servicio.crearUsuario(solicitud, {
          ...ENCARGADA_ACTUAL,
          permisos: ['usuarios.gestionar'],
        }),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION));
      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
    });

    it('el desarrollador no crea usuarios de la empresa (D15)', async function () {
      await expect(servicio.crearUsuario(solicitud, DESARROLLADOR_ACTUAL)).rejects.toThrow(
        new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION),
      );
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
      expect(repositorio.crearUsuario).not.toHaveBeenCalled();
    });

    it('el dueño crea usuarios de la empresa con un rol de empleado o de dueño', async function () {
      await servicio.crearUsuario(solicitud, DUENO_ACTUAL);
      await servicio.crearUsuario({ ...solicitud, rolId: 11 }, DUENO_ACTUAL);

      expect(repositorio.crearUsuario).toHaveBeenNthCalledWith(
        1,
        TX,
        expect.objectContaining({ clase: 'empleado', rolId: 13 }),
      );
      expect(repositorio.crearUsuario).toHaveBeenNthCalledWith(
        2,
        TX,
        expect.objectContaining({ clase: 'dueno', rolId: 11 }),
      );
    });

    it('crea el cliente con su dirección en la misma transacción', async function () {
      await servicio.crearUsuario(
        { ...solicitud, rolId: 15, direccion: 'Calle 5 # 3-2' },
        DUENO_ACTUAL,
      );

      expect(repositorio.crearUsuario).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ clase: 'cliente', rolId: 15 }),
      );
      expect(repositorio.crearClienteDeUsuario).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ telefono: '3990000001' }),
        'Calle 5 # 3-2',
      );
    });

    it('un usuario de clase cliente necesita dirección también con rolId', async function () {
      await expect(servicio.crearUsuario({ ...sinRol, rolId: 15 }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException('La dirección es obligatoria para un cliente'),
      );
    });

    it('si el rol desaparece al crear el usuario responde 400', async function () {
      repositorio.crearUsuario.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Foreign key constraint violated', {
          code: 'P2003',
          clientVersion: '7.10.0',
        }),
      );

      await expect(servicio.crearUsuario(solicitud, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException(MENSAJE_ROL_INEXISTENTE),
      );
    });
  });

  describe('crearUsuario: correo y conflictos simultáneos', function () {
    const solicitud = {
      nombre: 'Nuevo',
      telefono: '3990000001',
      contrasena: 'clave-segura',
      rolId: 13,
    };

    it('normaliza el correo antes de verificarlo y guardarlo', async function () {
      const usuario = await servicio.crearUsuario(
        { ...solicitud, correo: '  Prueba@Correo.COM ' },
        DUENO_ACTUAL,
      );

      expect(repositorio.buscarUsuarioPorCorreo).toHaveBeenCalledWith(
        'prueba@correo.com',
        undefined,
      );
      expect(repositorio.crearUsuario).toHaveBeenCalledWith(
        TX,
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

  describe('actualizarUsuario: roles y correo', function () {
    it('rechaza cambiar un cliente a un rol de empleado', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(5, 'cliente'));

      await expect(servicio.actualizarUsuario(5, { rolId: 12 }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException(
          'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
        ),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('rechaza convertir a un empleado en cliente, también con rolId', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      for (const cambio of [{ rolId: 15 }]) {
        await expect(servicio.actualizarUsuario(3, cambio, DUENO_ACTUAL)).rejects.toThrow(
          new BadRequestException(
            'Un empleado no puede convertirse en cliente. Crea un usuario nuevo.',
          ),
        );
      }
    });

    it.each(['cliente', 'encargada'] as const)(
      'permite enviar el mismo rol %s que ya tiene',
      async function (rol) {
        repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(5, rol));

        const rolId = rol === 'cliente' ? 15 : 12;
        await servicio.actualizarUsuario(5, { rolId, nombre: 'Nuevo nombre' }, DUENO_ACTUAL);

        expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
          5,
          expect.objectContaining({ rolId, nombre: 'Nuevo nombre' }),
          TX,
        );
      },
    );

    it('asigna un rol de la empresa por rolId', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      const usuario = await servicio.actualizarUsuario(3, { rolId: 20 }, DUENO_ACTUAL);

      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
        3,
        expect.objectContaining({ clase: 'empleado', rolId: 20 }),
        TX,
      );
      expect(usuario.rolAsignado?.id).toBe(20);
    });

    it('un rolId de otra empresa responde 400 sin cambiar al usuario', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      await expect(servicio.actualizarUsuario(3, { rolId: 99 }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException(MENSAJE_ROL_INEXISTENTE),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('el desarrollador no asigna roles de la empresa (D15)', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));

      await expect(
        servicio.actualizarUsuario(3, { rolId: 20 }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION));
      expect(repositorio.bloquearUsuarioParaCambio).not.toHaveBeenCalled();
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('la encargada no asigna roles, aunque tenga el permiso', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'empacador'));

      await expect(
        servicio.actualizarUsuario(
          3,
          { rolId: 12 },
          { ...ENCARGADA_ACTUAL, permisos: ['usuarios.gestionar'] },
        ),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION));
      expect(repositorio.bloquearUsuarioParaCambio).not.toHaveBeenCalled();
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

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

      await expect(servicio.actualizarUsuario(1, { rolId: 12 }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException('No puedes quitarte el rol de Administrador de la empresa'),
      );
    });

    it('impide desactivar al último dueño activo', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(1);

      await expect(servicio.actualizarUsuario(2, { activo: false }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException('Debe quedar al menos un Administrador de la empresa activo'),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('impide sacar de la clase dueño al último dueño activo', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(1);

      for (const cambio of [{ rolId: 12 }, { rolId: 20 }]) {
        await expect(servicio.actualizarUsuario(2, cambio, DUENO_ACTUAL)).rejects.toThrow(
          new BadRequestException('Debe quedar al menos un Administrador de la empresa activo'),
        );
      }
    });

    it('permite desactivar a otro dueño si quedan más dueños activos', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(2);

      await servicio.actualizarUsuario(2, { activo: false }, DUENO_ACTUAL);

      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
        2,
        { nombre: undefined, correo: undefined, activo: false },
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
    const NUEVO_USUARIO = {
      nombre: 'Nuevo',
      telefono: '3000000099',
      contrasena: 'clave-segura-1',
      rolId: 12,
    };

    it('los usuarios creados desde la empresa nunca son de clase desarrollador', async function () {
      await servicio.crearUsuario(NUEVO_USUARIO, DUENO_ACTUAL);

      const [, datos] = repositorio.crearUsuario.mock.calls[0] as [unknown, { clase: string }];
      expect(datos.clase).toBe('empleado');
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

    it.each([
      ['el dueño', 6, 'DUENO', MENSAJE_ROL_DE_DESARROLLADOR],
      ['un desarrollador distinto', 6, 'DESARROLLADOR', MENSAJE_SOLO_ADMINISTRACION],
      ['el propio desarrollador', 5, 'DESARROLLADOR', MENSAJE_SOLO_ADMINISTRACION],
    ] as const)(
      '%s no puede cambiar el rolId de un desarrollador',
      async function (_caso, id, quien, mensajeEsperado) {
        repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(id, 'desarrollador'));
        const actor = quien === 'DUENO' ? DUENO_ACTUAL : DESARROLLADOR_ACTUAL;

        for (const rolId of [12, 11, 99]) {
          await expect(servicio.actualizarUsuario(id, { rolId }, actor)).rejects.toThrow(
            new ForbiddenException(mensajeEsperado),
          );
        }
        expect(repositorio.buscarRolParaAsignar).not.toHaveBeenCalled();
        expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
      },
    );

    it('el desarrollador edita y desactiva a otro desarrollador', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(6, 'desarrollador'));
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(2);

      await servicio.actualizarUsuario(6, { nombre: 'Otro', activo: false }, DESARROLLADOR_ACTUAL);

      expect(repositorio.actualizarUsuario).toHaveBeenCalledTimes(1);
    });

    it('impide desactivar al último desarrollador activo', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(6, 'desarrollador'));
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(1);

      await expect(
        servicio.actualizarUsuario(6, { activo: false }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(new BadRequestException(MENSAJE_ULTIMO_DESARROLLADOR));
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('el último dueño activo sigue protegido también frente al desarrollador', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(2, 'dueno'));
      repositorio.contarDuenosActivos.mockResolvedValue(1);

      await expect(
        servicio.actualizarUsuario(2, { activo: false }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(
        new BadRequestException('Debe quedar al menos un Administrador de la empresa activo'),
      );
    });
  });

  describe('validaciones bajo bloqueo', function () {
    it('usa el usuario leído bajo bloqueo y no una lectura previa', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(3, 'encargada'));
      bloqueado('desarrollador');

      await expect(servicio.actualizarUsuario(3, { rolId: 13 }, DUENO_ACTUAL)).rejects.toThrow(
        new ForbiddenException(MENSAJE_ROL_DE_DESARROLLADOR),
      );
      expect(repositorio.buscarUsuarioPorId).not.toHaveBeenCalled();
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('revalida la restricción de clientes con la clase bloqueada', async function () {
      bloqueado('cliente');

      await expect(servicio.actualizarUsuario(3, { rolId: 12 }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException(
          'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
        ),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('revalida la autoedición con la clase bloqueada', async function () {
      bloqueado('dueno', true, 1);

      await expect(servicio.actualizarUsuario(1, { rolId: 12 }, DUENO_ACTUAL)).rejects.toThrow(
        new BadRequestException('No puedes quitarte el rol de Administrador de la empresa'),
      );
    });

    it('toma el bloqueo de dueños activos antes de la fila y cuenta dentro de la transacción', async function () {
      bloqueado('dueno');
      repositorio.contarDuenosActivos.mockImplementation(function () {
        orden.push('contar');
        return Promise.resolve(1);
      });

      await expect(
        servicio.actualizarUsuario(3, { activo: false }, DESARROLLADOR_ACTUAL),
      ).rejects.toThrow(
        new BadRequestException('Debe quedar al menos un Administrador de la empresa activo'),
      );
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

      await servicio.actualizarUsuario(3, { rolId: 12 }, DUENO_ACTUAL);

      expect(repositorio.contarDuenosActivos).not.toHaveBeenCalled();
      expect(repositorio.actualizarUsuario).toHaveBeenCalledTimes(1);
    });

    it('responde 404 si la fila bloqueada no existe', async function () {
      repositorio.bloquearUsuarioParaCambio.mockResolvedValue(null);

      await expect(servicio.actualizarUsuario(3, { rolId: 12 }, DUENO_ACTUAL)).rejects.toThrow(
        new NotFoundException('El usuario no existe'),
      );
    });
  });
});
