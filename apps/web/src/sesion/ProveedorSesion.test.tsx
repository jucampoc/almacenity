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
    </div>
  );
}

function renderizar() {
  return render(
    <ProveedorSesion>
      <ConsumidorSesion />
    </ProveedorSesion>,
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
});
