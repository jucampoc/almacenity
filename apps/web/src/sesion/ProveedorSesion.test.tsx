import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { iniciarSesion, obtenerPerfil } from '../api/seguridad';
import { guardarToken, leerToken } from './almacenamiento';
import { ProveedorSesion } from './ProveedorSesion';
import { useSesion } from './useSesion';

vi.mock('../api/seguridad', function () {
  return { iniciarSesion: vi.fn(), obtenerPerfil: vi.fn() };
});

const iniciarSesionSimulado = vi.mocked(iniciarSesion);
const obtenerPerfilSimulado = vi.mocked(obtenerPerfil);

function ConsumidorSesion() {
  const sesion = useSesion();
  let texto = 'Sin sesión';
  if (sesion.cargando) {
    texto = 'Cargando';
  } else if (sesion.usuario) {
    texto = `${sesion.usuario.nombre} (${sesion.usuario.rol})`;
  }
  return (
    <div>
      <p>{texto}</p>
      <button
        type="button"
        onClick={function () {
          void sesion.iniciarSesion('3000000001', 'clave');
        }}
      >
        Entrar
      </button>
      <button
        type="button"
        onClick={function () {
          sesion.establecerSesion({
            tokenAcceso: 'token-registro',
            usuario: { id: 40, nombre: 'Ana', rol: 'cliente' },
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
  });

  it('restaura la sesión desde un token válido', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue({ id: 2, nombre: 'Encargada', rol: 'encargada' });

    renderizar();

    expect(screen.getByText('Cargando')).toBeInTheDocument();
    expect(await screen.findByText('Encargada (encargada)')).toBeInTheDocument();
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

  it('iniciarSesion guarda el token y el usuario', async function () {
    iniciarSesionSimulado.mockResolvedValue({
      tokenAcceso: 'token-nuevo',
      usuario: { id: 1, nombre: 'Dueño', rol: 'dueno' },
    });
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Dueño (dueno)')).toBeInTheDocument();
    expect(iniciarSesionSimulado).toHaveBeenCalledWith({
      telefono: '3000000001',
      contrasena: 'clave',
    });
    expect(leerToken()).toBe('token-nuevo');
  });

  it('establecerSesion guarda el token y el usuario de una respuesta ya obtenida', async function () {
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Establecer' }));

    expect(await screen.findByText('Ana (cliente)')).toBeInTheDocument();
    expect(leerToken()).toBe('token-registro');
    expect(iniciarSesionSimulado).not.toHaveBeenCalled();
    expect(obtenerPerfilSimulado).not.toHaveBeenCalled();
  });

  it('cerrar sesión limpia la caché de consultas', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValue({ id: 1, nombre: 'Dueño', rol: 'dueno' });
    const clienteConsultas = new QueryClient();
    clienteConsultas.setQueryData(['usuarios', 'lista', {}], [{ id: 2 }]);
    renderizar(clienteConsultas);
    await screen.findByText('Dueño (dueno)');

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(await screen.findByText('Sin sesión')).toBeInTheDocument();
    expect(clienteConsultas.getQueryData(['usuarios', 'lista', {}])).toBeUndefined();
    expect(clienteConsultas.getQueryCache().getAll()).toHaveLength(0);
    expect(leerToken()).toBeNull();
  });

  it('refrescarSesion actualiza el usuario de la sesión', async function () {
    guardarToken('token-valido');
    obtenerPerfilSimulado.mockResolvedValueOnce({ id: 1, nombre: 'Dueño', rol: 'dueno' });
    renderizar();
    await screen.findByText('Dueño (dueno)');
    obtenerPerfilSimulado.mockResolvedValueOnce({ id: 1, nombre: 'Dueño principal', rol: 'dueno' });

    await userEvent.click(screen.getByRole('button', { name: 'Refrescar' }));

    expect(await screen.findByText('Dueño principal (dueno)')).toBeInTheDocument();
    expect(obtenerPerfilSimulado).toHaveBeenCalledTimes(2);
  });
});
