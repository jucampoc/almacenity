import { Test } from '@nestjs/testing';
import { PermisosRepository } from './permisos.repository';
import { PermisosService } from './permisos.service';

const TX = { soy: 'transaccion' };

describe('PermisosService.limpiarAjustesPorCambioDeRol', function () {
  let servicio: PermisosService;
  const repositorio = {
    listarAjustes: jest.fn(),
    eliminarAjustesDe: jest.fn(),
    registrarHistorialVarios: jest.fn(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    const modulo = await Test.createTestingModule({
      providers: [PermisosService, { provide: PermisosRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(PermisosService);
  });

  it('elimina los ajustes que dejan de servir, conserva los demás y registra un restablecer por cada uno', async function () {
    repositorio.listarAjustes.mockResolvedValue([
      { permiso: 'categorias.gestionar', tipo: 'quitado' },
      { permiso: 'costos.ver', tipo: 'concedido' },
      { permiso: 'mis_pedidos.ver', tipo: 'concedido' },
      { permiso: 'productos.ver', tipo: 'quitado' },
      { permiso: 'usuarios.gestionar', tipo: 'concedido' },
    ]);

    const eliminados = await servicio.limpiarAjustesPorCambioDeRol(TX as never, 7, 'empacador', 1);

    expect(repositorio.listarAjustes).toHaveBeenCalledWith(TX, 7);
    expect(eliminados).toEqual(['categorias.gestionar', 'mis_pedidos.ver']);
    expect(repositorio.eliminarAjustesDe).toHaveBeenCalledWith(TX, 7, [
      'categorias.gestionar',
      'mis_pedidos.ver',
    ]);
    expect(repositorio.registrarHistorialVarios).toHaveBeenCalledWith(TX, [
      { usuarioId: 7, permiso: 'categorias.gestionar', accion: 'restablecer', realizadoPorId: 1 },
      { usuarioId: 7, permiso: 'mis_pedidos.ver', accion: 'restablecer', realizadoPorId: 1 },
    ]);
  });

  it('al pasar a desarrollador elimina todos los ajustes', async function () {
    repositorio.listarAjustes.mockResolvedValue([
      { permiso: 'costos.ver', tipo: 'quitado' },
      { permiso: 'usuarios.gestionar', tipo: 'concedido' },
    ]);

    const eliminados = await servicio.limpiarAjustesPorCambioDeRol(
      TX as never,
      7,
      'desarrollador',
      1,
    );

    expect(eliminados).toEqual(['costos.ver', 'usuarios.gestionar']);
    expect(repositorio.registrarHistorialVarios).toHaveBeenCalledWith(
      TX,
      expect.arrayContaining([
        expect.objectContaining({ permiso: 'costos.ver', accion: 'restablecer' }),
        expect.objectContaining({ permiso: 'usuarios.gestionar', accion: 'restablecer' }),
      ]),
    );
  });

  it('si todos los ajustes siguen vigentes no escribe nada', async function () {
    repositorio.listarAjustes.mockResolvedValue([
      { permiso: 'costos.ver', tipo: 'concedido' },
      { permiso: 'productos.ver', tipo: 'quitado' },
    ]);

    await expect(
      servicio.limpiarAjustesPorCambioDeRol(TX as never, 7, 'empacador', 1),
    ).resolves.toEqual([]);
    expect(repositorio.eliminarAjustesDe).not.toHaveBeenCalled();
    expect(repositorio.registrarHistorialVarios).not.toHaveBeenCalled();
  });

  it('sin ajustes no escribe nada', async function () {
    repositorio.listarAjustes.mockResolvedValue([]);

    await expect(
      servicio.limpiarAjustesPorCambioDeRol(TX as never, 7, 'dueno', 1),
    ).resolves.toEqual([]);
    expect(repositorio.eliminarAjustesDe).not.toHaveBeenCalled();
    expect(repositorio.registrarHistorialVarios).not.toHaveBeenCalled();
  });
});
