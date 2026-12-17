import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { ClaseUsuario, RolPredeterminado } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { MENSAJE_ROL_DE_DESARROLLADOR, MENSAJE_SOLO_ADMINISTRACION } from './administracion';
import { MENSAJE_ROL_INEXISTENTE } from './roles/roles.service';
import {
  SeguridadRepository,
  type RolParaAsignar,
  type UsuarioConRol,
} from './seguridad.repository';
import {
  MENSAJE_SOLO_DESARROLLADOR,
  MENSAJE_ULTIMO_DESARROLLADOR,
  SeguridadService,
} from './seguridad.service';
import { IngresosMfaService } from './mfa/ingresos-mfa.service';
import { MENSAJE_ACTIVACION_PENDIENTE_NO_SE_CAMBIA } from './cuentas/mensajes-cuentas';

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
    codigosRecuperacionFallos: 0,
    contrasenaHash: 'hash-guardado',
    activo: true,
    activadaEn: new Date('2026-10-01T12:00:00.000Z'),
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
    buscarUsuarioPorId: jest.fn(),
    listarUsuarios: jest.fn(),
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
        pendiente: false,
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
            pendiente: usuario.activadaEn === null,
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
          correoVerificado: false,
          pendienteActivacion: false,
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
  });

  describe('actualizarUsuario', function () {
    it('no activa ni desactiva una cuenta pendiente de activación', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(
        crearUsuario(3, 'encargada', { activo: false, activadaEn: null, contrasenaHash: null }),
      );

      for (const activo of [true, false]) {
        await expect(servicio.actualizarUsuario(3, { activo }, DUENO_ACTUAL)).rejects.toThrow(
          new ConflictException(MENSAJE_ACTIVACION_PENDIENTE_NO_SE_CAMBIA),
        );
      }
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('cambia el nombre de una cuenta pendiente', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(
        crearUsuario(3, 'encargada', { activo: false, activadaEn: null, contrasenaHash: null }),
      );

      await servicio.actualizarUsuario(3, { nombre: 'Otro' }, DUENO_ACTUAL);

      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(
        3,
        expect.objectContaining({ nombre: 'Otro' }),
        TX,
      );
    });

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
  });

  describe('usuarios desarrolladores', function () {
    const ERROR_SOLO_DESARROLLADOR = new ForbiddenException(MENSAJE_SOLO_DESARROLLADOR);
    it('el dueño no puede editar ni desactivar a un desarrollador', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(crearUsuario(6, 'desarrollador'));
      repositorio.contarDesarrolladoresActivos.mockResolvedValue(3);

      await expect(servicio.actualizarUsuario(6, { nombre: 'X' }, DUENO_ACTUAL)).rejects.toThrow(
        ERROR_SOLO_DESARROLLADOR,
      );
      await expect(servicio.actualizarUsuario(6, { activo: false }, DUENO_ACTUAL)).rejects.toThrow(
        ERROR_SOLO_DESARROLLADOR,
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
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
