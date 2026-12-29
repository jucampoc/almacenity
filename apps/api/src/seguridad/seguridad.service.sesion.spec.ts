import type { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';

const USUARIO = {
  id: 7,
  nombre: 'Usuario 7',
  clase: 'empleado' as const,
  empresaId: 3,
  rolId: 2,
  rolNombre: 'Encargada',
  permisos: ['pedidos.ver_todos', 'usuarios.gestionar'],
  versionCredencial: 4,
  empresaSuspendida: false,
};

describe('SeguridadService: usuario vigente de una sesión', function () {
  const repositorio = { buscarUsuarioVigente: jest.fn() };
  const servicio = new SeguridadService(repositorio as unknown as SeguridadRepository);

  beforeEach(function () {
    repositorio.buscarUsuarioVigente.mockReset();
  });

  it('busca la cuenta dentro de su empresa y devuelve su rol y su versión de credencial', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(USUARIO);

    await expect(servicio.obtenerUsuarioVigente(7, 3)).resolves.toEqual({
      sub: 7,
      nombre: 'Usuario 7',
      empresaId: 3,
      clase: 'empleado',
      rolAsignado: { id: 2, nombre: 'Encargada', clase: 'empleado' },
      permisos: ['pedidos.ver_todos'],
      empresaSuspendida: false,
      versionCredencial: 4,
    });
    expect(repositorio.buscarUsuarioVigente).toHaveBeenCalledWith(7, 3);
  });

  it('una cuenta que ya no es vigente no tiene usuario', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(null);

    await expect(servicio.obtenerUsuarioVigente(7, 3)).resolves.toBeNull();
  });

  it('el desarrollador no tiene rol y solo conserva los permisos de plataforma (D156)', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue({
      ...USUARIO,
      clase: 'desarrollador',
      rolId: null,
      rolNombre: null,
      permisos: [],
    });

    await expect(servicio.obtenerUsuarioVigente(7, 3)).resolves.toMatchObject({
      rolAsignado: null,
      permisos: ['permisos.administrar'],
    });
  });
});
