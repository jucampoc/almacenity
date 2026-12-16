import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { condicionesRegistroCliente, verificarRegistroCliente } from '../../api/compra';
import { guardarCompraEnCurso } from '../../compra/almacenamiento';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';
import { PaginaConfirmarRegistro } from './PaginaConfirmarRegistro';

vi.mock('../../api/compra');

const condiciones = vi.mocked(condicionesRegistroCliente);
const verificar = vi.mocked(verificarRegistroCliente);
const TOKEN = 't'.repeat(43);
const CONTRASENA = 'clave-segura-1';
const RESULTADO = { codigoEmpresa: 'bodega', venceEn: '2027-01-20T00:00:00.000Z' };

function renderizar(entrada = `/confirmar-registro?empresa=bodega#${TOKEN}`) {
  const sesion = crearSesion();
  const enrutador = createMemoryRouter(
    [{ path: '/confirmar-registro', Component: PaginaConfirmarRegistro }],
    { initialEntries: [entrada] },
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return sesion;
}

async function completarFormulario() {
  const usuario = userEvent.setup();
  await usuario.type(await screen.findByLabelText('Nombre'), 'Ana');
  await usuario.type(screen.getByLabelText('Contraseña nueva'), CONTRASENA);
  await usuario.type(screen.getByLabelText('Confirma la contraseña'), CONTRASENA);
  const enviar = screen.getByRole('button', { name: 'Crear cuenta' });
  expect(enviar).toBeDisabled();
  await usuario.click(screen.getByLabelText(/Acepto los términos/));
  await usuario.click(screen.getByLabelText(/Acepto el aviso/));
  await usuario.click(enviar);
}

describe('enlace de registro de cliente (D228)', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    condiciones.mockResolvedValue({
      textos: [
        { finalidad: 'terminos', version: 't-1', url: 'https://textos.prueba/t' },
        { finalidad: 'aviso_tratamiento', version: 'a-1', url: 'https://textos.prueba/a' },
      ],
    });
    verificar.mockResolvedValue(RESULTADO);
  });

  it('fija nombre, contraseña y aceptaciones con el enlace, sin guardar el token ni la contraseña', async function () {
    const sesion = renderizar();
    await completarFormulario();

    expect(await screen.findByText(/vuelve a la pestaña/)).toBeVisible();
    expect(sesion.aplicarResultadoCentral).toHaveBeenCalledWith(RESULTADO);
    expect(verificar).toHaveBeenCalledExactlyOnceWith({
      codigoEmpresa: 'bodega',
      token: TOKEN,
      nombre: 'Ana',
      contrasena: CONTRASENA,
      aceptaciones: { terminos: 't-1', avisoTratamiento: 'a-1' },
    });
    const guardado = JSON.stringify({ ...sessionStorage, ...localStorage });
    expect(guardado).not.toContain(TOKEN);
    expect(guardado).not.toContain(CONTRASENA);
  });

  it('si la compra está en la misma pestaña, ofrece continuarla', async function () {
    guardarCompraEnCurso({ codigoEmpresa: 'bodega', lineas: [{ varianteId: 7, cantidad: 1 }] });
    renderizar();
    await completarFormulario();

    expect(await screen.findByRole('link', { name: 'Continuar con tu compra' })).toHaveAttribute(
      'href',
      '/comprar?empresa=bodega',
    );
  });

  it('un enlace vencido muestra el error y no abre sesión', async function () {
    verificar.mockRejectedValue(new ErrorApi(400, ['El enlace no es válido o ya venció.']));
    const sesion = renderizar();
    await completarFormulario();

    expect(await screen.findByText('El enlace no es válido o ya venció.')).toBeVisible();
    expect(sesion.aplicarResultadoCentral).not.toHaveBeenCalled();
  });

  it('sin token no consulta nada', function () {
    renderizar('/confirmar-registro?empresa=bodega');
    expect(screen.getByText(/Abre el enlace completo/)).toBeVisible();
    expect(condiciones).not.toHaveBeenCalled();
  });
});
