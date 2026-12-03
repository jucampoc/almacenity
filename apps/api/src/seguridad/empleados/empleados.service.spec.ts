import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ClaseUsuario } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import type { Transaccion, UsuarioConRol } from '../seguridad.repository';
import { EmpleadosRepository } from './empleados.repository';
import {
  EmpleadosService,
  MENSAJE_EMPLEADO_INEXISTENTE,
  MENSAJE_SIN_GESTION_EMPLEADOS,
} from './empleados.service';

const TX = { soy: 'tx' } as unknown as Transaccion;

function actor(clase: ClaseUsuario): UsuarioAutenticado {
  return {
    sub: 1,
    nombre: 'Actor',
    empresaId: 1,
    clase,
    rolAsignado: null,
    permisos: ['empleados.gestionar'],
  };
}

function empleado(id: number, cambios: Partial<UsuarioConRol> = {}): UsuarioConRol {
  return {
    id,
    nombre: `Empleado ${id}`,
    telefono: '3000000000',
    correo: null,
    clase: 'empleado',
    rolAsignado: { id: 30, nombre: 'Empleado', clase: 'empleado' },
    activo: true,
    creadoEn: new Date('2026-12-01T12:00:00Z'),
    ...cambios,
  } as unknown as UsuarioConRol;
}

describe('EmpleadosService', function () {
  let servicio: EmpleadosService;
  const repositorio = {
    enTransaccion: jest.fn<Promise<unknown>, [(tx: Transaccion) => Promise<unknown>]>(),
    listarComunes: jest.fn(),
    buscarComun: jest.fn(),
    bloquearComun: jest.fn(),
    actualizar: jest.fn(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    const modulo = await Test.createTestingModule({
      providers: [EmpleadosService, { provide: EmpleadosRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(EmpleadosService);
  });

  it.each(['desarrollador', 'cliente'] as const)(
    'rechaza con 403 a la clase %s aunque tenga el permiso',
    async function (clase) {
      const error = new ForbiddenException(MENSAJE_SIN_GESTION_EMPLEADOS);
      await expect(servicio.listar({}, actor(clase))).rejects.toThrow(error);
      await expect(servicio.obtener(5, actor(clase))).rejects.toThrow(error);
      await expect(servicio.actualizar(5, { activo: false }, actor(clase))).rejects.toThrow(error);
      expect(repositorio.listarComunes).not.toHaveBeenCalled();
      expect(repositorio.buscarComun).not.toHaveBeenCalled();
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    },
  );

  it.each(['dueno', 'empleado'] as const)(
    'la clase %s lista empleados comunes',
    async function (clase) {
      repositorio.listarComunes.mockResolvedValue([empleado(5)]);

      const resultado = await servicio.listar({ busqueda: 'emp' }, actor(clase));

      expect(repositorio.listarComunes).toHaveBeenCalledWith({ busqueda: 'emp' });
      expect(resultado).toEqual([
        expect.objectContaining({ id: 5, clase: 'empleado', creadoEn: '2026-12-01T12:00:00.000Z' }),
      ]);
    },
  );

  it('obtener responde 404 si no es un empleado común de la empresa', async function () {
    repositorio.buscarComun.mockResolvedValue(null);

    await expect(servicio.obtener(5, actor('empleado'))).rejects.toThrow(
      new NotFoundException(MENSAJE_EMPLEADO_INEXISTENTE),
    );
  });

  it('actualizar bloquea el empleado común y cambia solo nombre y estado', async function () {
    repositorio.bloquearComun.mockResolvedValue({ id: 5, rolId: 30 });
    repositorio.actualizar.mockResolvedValue(empleado(5, { nombre: 'Nuevo', activo: false }));

    const resultado = await servicio.actualizar(
      5,
      { nombre: 'Nuevo', activo: false },
      actor('empleado'),
    );

    expect(repositorio.bloquearComun).toHaveBeenCalledWith(TX, 5);
    expect(repositorio.actualizar).toHaveBeenCalledWith(TX, 5, { nombre: 'Nuevo', activo: false });
    expect(resultado).toMatchObject({ id: 5, nombre: 'Nuevo', activo: false });
  });

  it('actualizar responde 404 sin cambiar nada si el usuario no es un empleado común', async function () {
    repositorio.bloquearComun.mockResolvedValue(null);

    await expect(servicio.actualizar(5, { activo: false }, actor('dueno'))).rejects.toThrow(
      new NotFoundException(MENSAJE_EMPLEADO_INEXISTENTE),
    );
    expect(repositorio.actualizar).not.toHaveBeenCalled();
  });
});
