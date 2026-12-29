import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ErrorApi } from '../api/cliente';
import { obtenerPerfil } from '../api/seguridad';
import { cerrarSesionActual, entrarCentral } from '../api/sesiones';
import { crearPerfil } from '../pruebas/sesion';
import { guardarEmpresaPestana, leerEmpresaPestana, leerTiendaCliente } from './almacenamiento';
import { ProveedorSesion } from './ProveedorSesion';
import { useSesion } from './useSesion';

vi.mock('../api/seguridad', function () {
  return { obtenerPerfil: vi.fn() };
});

vi.mock('../api/sesiones', function () {
  return { entrarCentral: vi.fn(), cerrarSesionActual: vi.fn() };
});

const entrarSimulado = vi.mocked(entrarCentral);
const cerrarActualSimulado = vi.mocked(cerrarSesionActual);
const obtenerPerfilSimulado = vi.mocked(obtenerPerfil);

function Consumidor() {
  const sesion = useSesion();
  const [error, asignarError] = useState<string | null>(null);
  return (
    <div>
      <p>{sesion.usuario ? `Con sesión: ${sesion.usuario.nombre}` : 'Sin sesión'}</p>
      <p>{leerEmpresaPestana() ? 'Modo central' : 'Sin empresa activa'}</p>
      {error && <p>Error: {error}</p>}
      <button
        type="button"
        onClick={function () {
          sesion.iniciarSesionCentral(' Bodega ', 'ana@prueba.co', 'clave').catch(function (
            motivo: Error,
          ) {
            asignarError(motivo.message);
          });
        }}
      >
        Entrar central
      </button>
      <button
        type="button"
        onClick={function () {
          void sesion.iniciarSesionCentral('bodega', 'ana@prueba.co', 'clave', {
            terminos: 'prueba-1',
          });
        }}
      >
        Entrar aceptando
      </button>
      <button
        type="button"
        onClick={function () {
          sesion.cerrarSesion();
        }}
      >
        Salir
      </button>
    </div>
  );
}

function renderizar() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ProveedorSesion>
        <Consumidor />
      </ProveedorSesion>
    </QueryClientProvider>,
  );
}

const perfil = crearPerfil({ id: 9, nombre: 'Ana', rolPredeterminado: 'encargada' });

describe('sesión central por pestaña', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    entrarSimulado.mockReset();
    cerrarActualSimulado.mockReset();
    cerrarActualSimulado.mockResolvedValue(undefined);
    obtenerPerfilSimulado.mockReset();
  });

  it('recuerda la tienda solo cuando entra un cliente', async function () {
    entrarSimulado.mockResolvedValue({ codigoEmpresa: 'bodega', venceEn: '2026-12-03T22:00:00Z' });
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 5, nombre: 'Clara', rolPredeterminado: 'cliente' }),
    );
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar central' }));

    expect(await screen.findByText('Con sesión: Clara')).toBeInTheDocument();
    expect(leerTiendaCliente()).toBe('bodega');
  });

  it('guarda el código devuelto solo en sessionStorage y no crea token en localStorage', async function () {
    entrarSimulado.mockResolvedValue({ codigoEmpresa: 'bodega', venceEn: '2026-12-03T22:00:00Z' });
    obtenerPerfilSimulado.mockResolvedValue(perfil);
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar central' }));

    expect(await screen.findByText('Con sesión: Ana')).toBeInTheDocument();
    expect(screen.getByText('Modo central')).toBeInTheDocument();
    expect(entrarSimulado).toHaveBeenCalledWith({
      codigoEmpresa: ' Bodega ',
      identificador: 'ana@prueba.co',
      contrasena: 'clave',
    });
    expect(leerEmpresaPestana()).toBe('bodega');
    expect(localStorage.length).toBe(0);
  });

  it('envía las aceptaciones junto con las credenciales', async function () {
    entrarSimulado.mockResolvedValue({ codigoEmpresa: 'bodega', venceEn: '2026-12-03T22:00:00Z' });
    obtenerPerfilSimulado.mockResolvedValue(perfil);
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar aceptando' }));

    expect(await screen.findByText('Con sesión: Ana')).toBeInTheDocument();
    expect(entrarSimulado).toHaveBeenCalledWith({
      codigoEmpresa: 'bodega',
      identificador: 'ana@prueba.co',
      contrasena: 'clave',
      aceptaciones: { terminos: 'prueba-1' },
    });
  });

  it('al salir cierra la sesión actual en el servidor y borra el código', async function () {
    guardarEmpresaPestana('bodega');
    obtenerPerfilSimulado.mockResolvedValue(perfil);
    renderizar();
    expect(await screen.findByText('Con sesión: Ana')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(screen.getByText('Sin sesión')).toBeInTheDocument();
    expect(leerEmpresaPestana()).toBeNull();
    await waitFor(function () {
      expect(cerrarActualSimulado).toHaveBeenCalledExactlyOnceWith('bodega');
    });
  });

  it('si la sesión de la cookie ya no es válida al cargar, olvida el código sin llamar al cierre', async function () {
    guardarEmpresaPestana('bodega');
    obtenerPerfilSimulado.mockRejectedValue(new ErrorApi(401, ['La sesión no es válida o expiró']));
    renderizar();

    await waitFor(function () {
      expect(screen.getByText('Sin sesión')).toBeInTheDocument();
    });
    expect(leerEmpresaPestana()).toBeNull();
    expect(cerrarActualSimulado).not.toHaveBeenCalled();
  });

  it('muestra el error genérico de la API y no guarda código si la entrada falla', async function () {
    entrarSimulado.mockRejectedValue(
      new ErrorApi(401, ['No se pudo iniciar sesión con esos datos.']),
    );
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar central' }));

    expect(
      await screen.findByText('Error: No se pudo iniciar sesión con esos datos.'),
    ).toBeInTheDocument();
    expect(leerEmpresaPestana()).toBeNull();
    expect(obtenerPerfilSimulado).not.toHaveBeenCalled();
  });
});
