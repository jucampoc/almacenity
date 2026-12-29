import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { consumirResultadoCompra } from '../../api/compra';
import {
  CLAVE_CARRITO_MAYORISTA,
  leerCarrito,
  serializarCarrito,
} from '../../carrito/almacenamiento';
import { ContextoCarrito, type ValorCarrito } from '../../carrito/contexto';
import { recordarEnlaceMayorista } from '../../catalogo/enlaceMayorista';
import { crearLineaCarrito } from '../../pruebas/catalogo';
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
    consumir.mockResolvedValue({
      numero: 45,
      estado: 'pendiente',
      total: 30000,
      lineas: 1,
      mayorista: false,
    });
    const vaciar = renderizar('#codigo-de-prueba');

    expect(await screen.findByText('Pedido #45 recibido')).toBeVisible();
    expect(consumir).toHaveBeenCalledExactlyOnceWith('codigo-de-prueba');
    expect(window.location.hash).toBe('');
    expect(vaciar).toHaveBeenCalledOnce();
  });

  it('después de una compra mayorista vacía ese carrito y vuelve a su catálogo', async function () {
    const codigo = 'a'.repeat(32);
    recordarEnlaceMayorista(codigo);
    localStorage.setItem(CLAVE_CARRITO_MAYORISTA, serializarCarrito([crearLineaCarrito()]));
    consumir.mockResolvedValue({
      numero: 45,
      estado: 'pendiente',
      total: 30000,
      lineas: 1,
      mayorista: true,
    });
    const vaciar = renderizar('#codigo-de-prueba');

    expect(await screen.findByRole('link', { name: 'Seguir comprando' })).toHaveAttribute(
      'href',
      `/mayorista/${codigo}`,
    );
    expect(vaciar).not.toHaveBeenCalled();
    expect(leerCarrito(CLAVE_CARRITO_MAYORISTA)).toEqual([]);
    sessionStorage.clear();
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
