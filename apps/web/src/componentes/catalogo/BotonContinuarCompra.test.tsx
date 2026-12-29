import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { emitirTraspasoCompra } from '../../api/compra';
import { ContextoCarrito, type ValorCarrito } from '../../carrito/contexto';
import { BotonContinuarCompra } from './BotonContinuarCompra';

vi.mock('../../api/compra');

const emitir = vi.mocked(emitirTraspasoCompra);

function renderizar() {
  const lineas = [
    { varianteId: 7, cantidad: 3, noDisponible: false },
    { varianteId: 8, cantidad: 1, noDisponible: true },
  ];
  render(
    <ContextoCarrito value={{ lineas } as unknown as ValorCarrito}>
      <BotonContinuarCompra />
    </ContextoCarrito>,
  );
}

describe('continuar la compra desde la tienda', function () {
  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('envía solo variantes disponibles y va a la dirección que devuelve la API', async function () {
    const asignar = vi.fn();
    vi.stubGlobal('location', { assign: asignar });
    const url = 'https://app.almacenity.prueba/comprar?empresa=bodega#token';
    emitir.mockResolvedValue({ url, venceEn: '2027-01-20T00:00:00.000Z' });
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Continuar compra' }));

    expect(emitir).toHaveBeenCalledWith({ lineas: [{ varianteId: 7, cantidad: 3 }] });
    expect(asignar).toHaveBeenCalledWith(url);
  });

  it('si falla muestra el error y permite reintentar', async function () {
    emitir.mockRejectedValue(new ErrorApi(429, ['Demasiados intentos.']));
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Continuar compra' }));

    expect(await screen.findByText('Demasiados intentos.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Continuar compra' })).toBeEnabled();
  });
});
