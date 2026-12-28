import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ErrorApi } from '../api/cliente';
import { verificarCorreoOperador } from '../api/plataforma';
import { PaginaVerificarCorreo } from './PaginaVerificarCorreo';
import { buscarEstado } from '../pruebas/consultas';

vi.mock('../api/plataforma', function () {
  return { verificarCorreoOperador: vi.fn() };
});

const verificarSimulado = vi.mocked(verificarCorreoOperador);
const TOKEN = 'A'.repeat(43);

function renderizar(hash: string) {
  const enrutador = createMemoryRouter(
    [{ path: '/verificar-correo', Component: PaginaVerificarCorreo }],
    {
      initialEntries: [{ pathname: '/verificar-correo', hash }],
    },
  );
  render(<RouterProvider router={enrutador} />);
}

describe('PaginaVerificarCorreo', function () {
  beforeEach(function () {
    verificarSimulado.mockReset();
    window.history.replaceState(null, '', '/verificar-correo');
  });

  it('pone el título y no llama a la API hasta que la persona confirma', function () {
    renderizar(`#token=${TOKEN}`);

    expect(document.title).toBe('Verificar correo · Almacenity');
    expect(screen.getByRole('button', { name: 'Verificar correo' })).toBeEnabled();
    expect(verificarSimulado).not.toHaveBeenCalled();
  });

  it('envía el token del fragmento en el cuerpo y muestra el correo verificado', async function () {
    verificarSimulado.mockResolvedValue({ verificado: true });
    const usuario = userEvent.setup();
    renderizar(`#token=${TOKEN}`);

    await usuario.click(screen.getByRole('button', { name: 'Verificar correo' }));

    expect(verificarSimulado).toHaveBeenCalledWith(TOKEN);
    expect(await buscarEstado()).toHaveTextContent('Tu correo quedó verificado.');
    expect(screen.queryByRole('button', { name: 'Verificar correo' })).not.toBeInTheDocument();
  });

  it('con un enlace usado, vencido o inválido muestra la respuesta genérica', async function () {
    verificarSimulado.mockResolvedValue({ verificado: false });
    const usuario = userEvent.setup();
    renderizar(`#token=${TOKEN}`);

    await usuario.click(screen.getByRole('button', { name: 'Verificar correo' }));

    expect(await buscarEstado()).toHaveTextContent('El enlace no es válido o ya venció.');
  });

  it('muestra el error de la API y permite reintentar', async function () {
    verificarSimulado.mockRejectedValueOnce(
      new ErrorApi(503, ['La verificación no está disponible.']),
    );
    const usuario = userEvent.setup();
    renderizar(`#token=${TOKEN}`);

    await usuario.click(screen.getByRole('button', { name: 'Verificar correo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La verificación no está disponible.',
    );
    expect(screen.getByRole('button', { name: 'Verificar correo' })).toBeEnabled();
  });

  it('sin token en el fragmento no ofrece verificar', function () {
    renderizar('');

    expect(
      screen.getByText('Abre el enlace completo que recibiste en tu correo.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verificar correo' })).not.toBeInTheDocument();
  });

  it('quita el fragmento con el token de la barra de direcciones', function () {
    window.history.replaceState(null, '', `/verificar-correo#token=${TOKEN}`);
    renderizar(`#token=${TOKEN}`);

    expect(window.location.hash).toBe('');
    expect(window.location.href).not.toContain(TOKEN);
  });
});
