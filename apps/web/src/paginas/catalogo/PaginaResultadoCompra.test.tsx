import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { consumirResultadoCompra } from '../../api/compra';
import { ContextoCarrito, type ValorCarrito } from '../../carrito/contexto';
import { PaginaResultadoCompra } from './PaginaResultadoCompra';

vi.mock('../../api/compra');

const consumir = vi.mocked(consumirResultadoCompra);

function renderizar(fragmento: string) {
  window.history.replaceState(null, '', `/catalogo/resultado${fragmento}`);
  const vaciar = vi.fn();
  render(
    <ContextoCarrito value={{ vaciar } as unknown as ValorCarrito}>
      <MemoryRouter>
        <PaginaResultadoCompra />
      </MemoryRouter>
    </ContextoCarrito>,
  );
  return vaciar;
}

describe('resultado de la compra en la tienda', function () {
  beforeEach(function () {
    consumir.mockReset();
  });

  it('usa el código una vez, lo quita de la dirección y vacía el carrito', async function () {
    consumir.mockResolvedValue({ numero: 45, estado: 'pendiente', total: 30000, lineas: 1 });
    const vaciar = renderizar('#codigo-de-prueba');

    expect(await screen.findByText('Pedido #45 recibido')).toBeVisible();
    expect(consumir).toHaveBeenCalledExactlyOnceWith('codigo-de-prueba');
    expect(window.location.hash).toBe('');
    expect(vaciar).toHaveBeenCalledOnce();
  });

  it('con un código vencido o usado muestra el error y conserva el carrito', async function () {
    consumir.mockRejectedValue(new ErrorApi(400, ['Este enlace de resultado venció o ya se usó.']));
    const vaciar = renderizar('#codigo-vencido');

    expect(await screen.findByText('Este enlace de resultado venció o ya se usó.')).toBeVisible();
    expect(vaciar).not.toHaveBeenCalled();
  });

  it('sin código no consulta', function () {
    renderizar('');

    expect(screen.getByText('El enlace del resultado está incompleto.')).toBeVisible();
    expect(consumir).not.toHaveBeenCalled();
  });
});
