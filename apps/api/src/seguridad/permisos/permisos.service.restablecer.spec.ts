import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PERMISOS_POR_ROL, type Rol } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { PermisosRepository } from './permisos.repository';
import {
  MENSAJE_PERMISOS_DESARROLLADOR,
  MENSAJE_RESTABLECER_PROPIOS,
  MENSAJE_USUARIO_INEXISTENTE,
  PermisosService,
} from './permisos.service';

const TX = { soy: 'transaccion' };
const ACTOR: UsuarioAutenticado = {
  sub: 1,
  empresaId: 1,
  nombre: 'Desarrollador',
  rol: 'desarrollador',
  permisos: [],
};

describe('PermisosService.restablecerPermisos', function () {
  let servicio: PermisosService;
  const orden: string[] = [];
  const repositorio = {
    enTransaccion: jest.fn(),
    bloquearUsuario: jest.fn(),
    listarCodigosAjustes: jest.fn(),
    eliminarAjustes: jest.fn(),
    registrarHistorialVarios: jest.fn(),
    buscarUsuarioConAjustes: jest.fn(),
  };

  function prepararUsuario(rol: Rol, codigos: string[]) {
    repositorio.bloquearUsuario.mockImplementation(function () {
      orden.push('bloquear');
      return Promise.resolve({ id: 7, rol });
    });
    repositorio.listarCodigosAjustes.mockImplementation(function () {
      orden.push('leer');
      return Promise.resolve(codigos);
    });
    repositorio.buscarUsuarioConAjustes.mockResolvedValue({ id: 7, rol, permisos: [] });
  }

  function sinEscrituras() {
    expect(repositorio.eliminarAjustes).not.toHaveBeenCalled();
    expect(repositorio.registrarHistorialVarios).not.toHaveBeenCalled();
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
    repositorio.eliminarAjustes.mockImplementation(function () {
      orden.push('eliminar');
      return Promise.resolve();
    });
    repositorio.registrarHistorialVarios.mockImplementation(function () {
      orden.push('historial');
      return Promise.resolve();
    });
    const modulo = await Test.createTestingModule({
      providers: [PermisosService, { provide: PermisosRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(PermisosService);
  });

  it('elimina varios ajustes y registra un restablecer por cada uno con el autor', async function () {
    prepararUsuario('encargada', ['costos.ver', 'usuarios.gestionar']);

    const permisos = await servicio.restablecerPermisos(7, ACTOR);

    expect(orden).toEqual(['bloquear', 'leer', 'eliminar', 'historial']);
    expect(repositorio.bloquearUsuario).toHaveBeenCalledWith(TX, 7);
    expect(repositorio.eliminarAjustes).toHaveBeenCalledWith(TX, 7);
    expect(repositorio.registrarHistorialVarios).toHaveBeenCalledWith(TX, [
      { usuarioId: 7, permiso: 'costos.ver', accion: 'restablecer', realizadoPorId: 1 },
      { usuarioId: 7, permiso: 'usuarios.gestionar', accion: 'restablecer', realizadoPorId: 1 },
    ]);
    expect(repositorio.buscarUsuarioConAjustes).toHaveBeenCalledWith(7, TX);
    expect(permisos).toEqual({
      usuarioId: 7,
      rol: 'encargada',
      efectivos: [...PERMISOS_POR_ROL.encargada],
      porDefecto: [...PERMISOS_POR_ROL.encargada],
      ajustes: [],
    });
  });

  it('sin ajustes responde los permisos del rol sin escribir', async function () {
    prepararUsuario('empacador', []);

    const permisos = await servicio.restablecerPermisos(7, ACTOR);

    sinEscrituras();
    expect(permisos.efectivos).toEqual([...PERMISOS_POR_ROL.empacador]);
  });

  it('rechaza restablecer los propios permisos sin abrir la transacción', async function () {
    await expect(servicio.restablecerPermisos(1, ACTOR)).rejects.toThrow(
      new BadRequestException(MENSAJE_RESTABLECER_PROPIOS),
    );
    expect(repositorio.enTransaccion).not.toHaveBeenCalled();
  });

  it('rechaza a un usuario desarrollador sin leer ni escribir ajustes', async function () {
    prepararUsuario('desarrollador', ['costos.ver']);

    await expect(servicio.restablecerPermisos(7, ACTOR)).rejects.toThrow(
      new BadRequestException(MENSAJE_PERMISOS_DESARROLLADOR),
    );
    expect(repositorio.listarCodigosAjustes).not.toHaveBeenCalled();
    sinEscrituras();
  });

  it('responde 404 si el usuario no existe', async function () {
    repositorio.bloquearUsuario.mockResolvedValue(null);

    await expect(servicio.restablecerPermisos(99, ACTOR)).rejects.toThrow(
      new NotFoundException(MENSAJE_USUARIO_INEXISTENTE),
    );
    expect(repositorio.listarCodigosAjustes).not.toHaveBeenCalled();
    sinEscrituras();
  });
});
