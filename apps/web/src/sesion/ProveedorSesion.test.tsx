import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import type { PerfilUsuario } from '@almacenity/tipos';
import { CODIGO_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import { ErrorApi, solicitar } from '../api/cliente';
import { iniciarSesion, obtenerPerfil } from '../api/seguridad';
import { evaluarPush, retirarPushDelDispositivo } from '../notificaciones/push';
import { crearPerfil } from '../pruebas/sesion';
import { guardarToken, leerToken } from './almacenamiento';
import { ProveedorSesion } from './ProveedorSesion';
import { useSesion } from './useSesion';
import { nombreDelRol } from './etiquetasRol';

vi.mock('../api/seguridad', function () {
  return { iniciarSesion: vi.fn(), obtenerPerfil: vi.fn() };
});

vi.mock('../notificaciones/push', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../notificaciones/push')>();
  return {
    ...original,
    evaluarPush: vi.fn().mockResolvedValue('activo'),
    retirarPushDelDispositivo: vi.fn().mockResolvedValue(undefined),
  };
});

const iniciarSesionSimulado = vi.mocked(iniciarSesion);
const obtenerPerfilSimulado = vi.mocked(obtenerPerfil);

function ConsumidorSesion() {
  const sesion = useSesion();
  const [error, asignarError] = useState<string | null>(null);
  let texto = 'Sin sesión';
  if (sesion.cargando) {
    texto = 'Cargando';
  } else if (sesion.usuario) {
    texto = `${sesion.usuario.nombre} (${nombreDelRol(sesion.usuario)})`;
  }
  return (
    <div>
      <p>{texto}</p>
      {sesion.usuario && <p>Permisos: {sesion.usuario.permisos.join(', ')}</p>}
      {error && <p>Error: {error}</p>}
      <button
        type="button"
        onClick={function () {
          sesion.iniciarSesion('3000000001', 'clave').catch(function (motivo: Error) {
            asignarError(motivo.message);
          });
        }}
      >
        Entrar
      </button>
      <button
        type="button"
        onClick={function () {
          sesion
            .establecerSesion({
              tokenAcceso: 'token-registro',
              usuario: { id: 40, nombre: 'Ana', clase: 'cliente' },
            })
            .catch(function (motivo: Error) {
              asignarError(motivo.message);
            });
        }}
      >
        Establecer
      </button>
      <button
        type="button"
        onClick={function () {
          sesion.cerrarSesion();
        }}
      >
        Salir
      </button>
      <button
        type="button"
        onClick={function () {
          void sesion.refrescarSesion();
        }}
      >
        Refrescar
      </button>
    </div>
  );
}

function renderizar(clienteConsultas: QueryClient = new QueryClient()) {
  return render(
    <QueryClientProvider client={clienteConsultas}>
      <ProveedorSesion>
        <ConsumidorSesion />
      </ProveedorSesion>
    </QueryClientProvider>,
  );
}

describe('ProveedorSesion', function () {
  beforeEach(function () {
    localStorage.clear();
    iniciarSesionSimulado.mockReset();
    obtenerPerfilSimulado.mockReset();
    vi.mocked(evaluarPush).mockClear();
  });

  it('al restaurar la sesión evalúa push sin interacción', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' }),
    );

    renderizar();

    await screen.findByText('Encargada (Encargada)');
    await waitFor(function () {
      expect(evaluarPush).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(evaluarPush).mock.calls[0][0].interactivo).toBe(false);
  });

  it('al iniciar sesión o registrarse evalúa push en el gesto, después de validar el perfil', async function () {
    iniciarSesionSimulado.mockResolvedValue({
      tokenAcceso: 'token-nuevo',
      usuario: { id: 5, nombre: 'Cliente', clase: 'cliente' },
    });
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 5, nombre: 'Cliente', rolPredeterminado: 'cliente' }),
    );
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await screen.findByText('Cliente (Cliente)');
    await waitFor(function () {
      expect(evaluarPush).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(evaluarPush).mock.calls[0][0].interactivo).toBe(true);
    expect(obtenerPerfilSimulado.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(evaluarPush).mock.invocationCallOrder[0],
    );
  });

  it('si el perfil falla al iniciar sesión no evalúa push', async function () {
    iniciarSesionSimulado.mockResolvedValue({
      tokenAcceso: 'token-nuevo',
      usuario: { id: 5, nombre: 'Cliente', clase: 'cliente' },
    });
    obtenerPerfilSimulado.mockRejectedValue(new Error('caído'));
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Error: caído')).toBeInTheDocument();
    expect(evaluarPush).not.toHaveBeenCalled();
  });

  it('restaura la sesión desde un token válido', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' }),
    );

    renderizar();

    expect(screen.getByText('Cargando')).toBeInTheDocument();
    expect(await screen.findByText('Encargada (Encargada)')).toBeInTheDocument();
    expect(leerToken()).toBe('token-valido');
  });

  it('borra un token inválido', async function () {
    guardarToken('token-invalido');
    obtenerPerfilSimulado.mockRejectedValue(new Error('401'));

    renderizar();

    expect(await screen.findByText('Sin sesión')).toBeInTheDocument();
    expect(leerToken()).toBeNull();
  });

  it('no consulta el perfil si no hay token', function () {
    renderizar();

    expect(screen.getByText('Sin sesión')).toBeInTheDocument();
    expect(obtenerPerfilSimulado).not.toHaveBeenCalled();
  });

  it('iniciarSesion guarda el token y carga el perfil con sus permisos antes de resolver', async function () {
    iniciarSesionSimulado.mockResolvedValue({
      tokenAcceso: 'token-nuevo',
      usuario: { id: 1, nombre: 'Dueño', clase: 'dueno' },
    });
    obtenerPerfilSimulado.mockImplementation(function () {
      expect(leerToken()).toBe('token-nuevo');
      return Promise.resolve(
        crearPerfil({
          id: 1,
          nombre: 'Dueño',
          rolPredeterminado: 'dueno',
          permisos: ['usuarios.gestionar', 'ubicaciones.gestionar'],
        }),
      );
    });
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Dueño (Administrador de la empresa)')).toBeInTheDocument();
    expect(
      screen.getByText('Permisos: usuarios.gestionar, ubicaciones.gestionar'),
    ).toBeInTheDocument();
    expect(iniciarSesionSimulado).toHaveBeenCalledWith({
      telefono: '3000000001',
      contrasena: 'clave',
    });
    expect(obtenerPerfilSimulado).toHaveBeenCalledTimes(1);
    expect(leerToken()).toBe('token-nuevo');
  });

  it('establecerSesion guarda el token y usa el perfil, no el usuario de la respuesta', async function () {
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({
        id: 40,
        nombre: 'Ana Pérez',
        rolPredeterminado: 'cliente',
        permisos: ['mis_pedidos.ver'],
      }),
    );
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Establecer' }));

    expect(await screen.findByText('Ana Pérez (Cliente)')).toBeInTheDocument();
    expect(screen.getByText('Permisos: mis_pedidos.ver')).toBeInTheDocument();
    expect(leerToken()).toBe('token-registro');
    expect(iniciarSesionSimulado).not.toHaveBeenCalled();
  });

  it.each([
    ['iniciar sesión', 'Entrar'],
    ['establecer la sesión', 'Establecer'],
  ])(
    'si falla el perfil al %s, borra el token, no deja usuario y propaga el error',
    async function (_caso, boton) {
      iniciarSesionSimulado.mockResolvedValue({
        tokenAcceso: 'token-nuevo',
        usuario: { id: 1, nombre: 'Dueño', clase: 'dueno' },
      });
      obtenerPerfilSimulado.mockRejectedValue(new ErrorApi(500, ['Falló el perfil']));
      const clienteConsultas = new QueryClient();
      clienteConsultas.setQueryData(['usuarios', 'lista', {}], [{ id: 2 }]);
      renderizar(clienteConsultas);

      await userEvent.click(screen.getByRole('button', { name: boton }));

      expect(await screen.findByText('Error: Falló el perfil')).toBeInTheDocument();
      expect(screen.getByText('Sin sesión')).toBeInTheDocument();
      expect(leerToken()).toBeNull();
      expect(clienteConsultas.getQueryCache().getAll()).toHaveLength(0);
    },
  );

  it('cerrar sesión limpia la caché de consultas', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' }),
    );
    const clienteConsultas = new QueryClient();
    clienteConsultas.setQueryData(['usuarios', 'lista', {}], [{ id: 2 }]);
    renderizar(clienteConsultas);
    await screen.findByText('Dueño (Administrador de la empresa)');

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(await screen.findByText('Sin sesión')).toBeInTheDocument();
    expect(clienteConsultas.getQueryData(['usuarios', 'lista', {}])).toBeUndefined();
    expect(clienteConsultas.getQueryCache().getAll()).toHaveLength(0);
    expect(leerToken()).toBeNull();
  });

  it('cerrar sesión retira la suscripción push del dispositivo con el token que tenía', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' }),
    );
    const retirar = vi.mocked(retirarPushDelDispositivo);
    retirar.mockClear();
    retirar.mockImplementation(function (token) {
      expect(leerToken()).toBe(token);
      return Promise.resolve();
    });
    renderizar();
    await screen.findByText('Dueño (Administrador de la empresa)');

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(retirar).toHaveBeenCalledTimes(1);
    expect(retirar).toHaveBeenCalledWith('token-valido');
    expect(leerToken()).toBeNull();
  });

  it('refrescarSesion actualiza el usuario de la sesión', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValueOnce(
      crearPerfil({ id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' }),
    );
    renderizar();
    await screen.findByText('Dueño (Administrador de la empresa)');
    obtenerPerfilSimulado.mockResolvedValueOnce(
      crearPerfil({
        id: 1,
        nombre: 'Dueño principal',
        rolPredeterminado: 'dueno',
        permisos: ['usuarios.gestionar', 'costos.ver'],
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Refrescar' }));

    expect(
      await screen.findByText('Dueño principal (Administrador de la empresa)'),
    ).toBeInTheDocument();
    expect(screen.getByText('Permisos: usuarios.gestionar, costos.ver')).toBeInTheDocument();
    expect(obtenerPerfilSimulado).toHaveBeenCalledTimes(2);
  });

  it('actualizarUsuario reemplaza el usuario en memoria sin guardar datos de contacto', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' }),
    );
    const clienteConsultas = new QueryClient();
    const { result } = renderHook(useSesion, {
      wrapper: function Envoltorio({ children }: { children: ReactNode }) {
        return (
          <QueryClientProvider client={clienteConsultas}>
            <ProveedorSesion>{children}</ProveedorSesion>
          </QueryClientProvider>
        );
      },
    });
    await waitFor(function () {
      expect(result.current.usuario).not.toBeNull();
    });

    act(function () {
      result.current.actualizarUsuario({
        ...crearPerfil({ id: 9, nombre: 'Cliente Renombrado', rolPredeterminado: 'cliente' }),
        telefono: '3009998877',
        correo: 'nuevo@ejemplo.com',
      } as PerfilUsuario);
    });

    expect(result.current.usuario).toEqual(
      crearPerfil({ id: 9, nombre: 'Cliente Renombrado', rolPredeterminado: 'cliente' }),
    );
    expect(JSON.stringify({ ...localStorage })).not.toContain('3009998877');
  });

  it('con la empresa suspendida guarda el perfil solo con los permisos de lectura (15k)', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue({
      ...crearPerfil({ id: 1, nombre: 'Dueña', rolPredeterminado: 'dueno' }),
      permisos: ['productos.ver', 'productos.gestionar', 'reportes.ver'],
      empresaSuspendida: true,
    });
    const { result } = renderHook(useSesion, {
      wrapper: function ({ children }: { children: ReactNode }) {
        return (
          <QueryClientProvider client={new QueryClient()}>
            <ProveedorSesion>{children}</ProveedorSesion>
          </QueryClientProvider>
        );
      },
    });

    await waitFor(function () {
      expect(result.current.usuario?.permisos).toEqual(['productos.ver', 'reportes.ver']);
    });
    expect(result.current.usuario?.empresaSuspendida).toBe(true);
  });

  it('un 403 EMPRESA_SUSPENDIDA vuelve a leer el perfil y cierra la sesión si ya no es válida (15k)', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValueOnce(
      crearPerfil({ id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' }),
    );
    renderizar();
    expect(await screen.findByText('Encargada (Encargada)')).toBeInTheDocument();
    obtenerPerfilSimulado.mockRejectedValueOnce(new ErrorApi(403, ['Suspendida']));
    vi.stubGlobal(
      'fetch',
      vi.fn(async function () {
        return new Response(
          JSON.stringify({ statusCode: 403, message: 'x', codigo: CODIGO_EMPRESA_SUSPENDIDA }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    await act(async function () {
      await solicitar('/inventario/cuartos', { metodo: 'POST' }).catch(function () {
        return null;
      });
    });

    expect(await screen.findByText('Sin sesión')).toBeInTheDocument();
    expect(leerToken()).toBeNull();
    vi.unstubAllGlobals();
  });
});
