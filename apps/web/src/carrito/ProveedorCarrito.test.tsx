import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listarVariantesCarrito } from '../api/catalogo';
import { CLAVE_CARRITO, serializarCarrito } from './almacenamiento';
import type { CambioCarrito, DatosLineaCarrito, LineaCarrito } from './lineas';
import { ProveedorCarrito } from './ProveedorCarrito';
import { useCarrito } from './useCarrito';

vi.mock('../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn() };
});

const listarSimulado = vi.mocked(listarVariantesCarrito);

const ESCOBA: DatosLineaCarrito = {
  varianteId: 1,
  productoId: 1,
  codigo: 'P-001',
  nombre: 'Escoba plástica',
  variante: null,
  codigoVariante: null,
  precio: 9900,
  disponible: 3,
  fotoMiniatura: null,
};

let ultimosCambios: CambioCarrito[] = [];

function Consumidor() {
  const { lineas, unidades, total, agregar, quitar, revalidar } = useCarrito();
  return (
    <div>
      <span>Unidades: {unidades}</span>
      <span>Total: {total}</span>
      <span>Líneas: {lineas.length}</span>
      <button
        type="button"
        onClick={function () {
          agregar(ESCOBA, 2);
        }}
      >
        Agregar escoba
      </button>
      <button
        type="button"
        onClick={function () {
          quitar(1);
        }}
      >
        Quitar escoba
      </button>
      <button
        type="button"
        onClick={function () {
          void revalidar().then(function (cambios) {
            ultimosCambios = cambios;
          });
        }}
      >
        Revalidar
      </button>
    </div>
  );
}

function renderizar() {
  return render(
    <ProveedorCarrito>
      <Consumidor />
    </ProveedorCarrito>,
  );
}

describe('ProveedorCarrito', function () {
  beforeEach(function () {
    localStorage.clear();
    listarSimulado.mockReset();
    ultimosCambios = [];
  });

  it('agrega, persiste en localStorage y se restaura al volver a montar', async function () {
    const usuario = userEvent.setup();
    const primero = renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Agregar escoba' }));
    await usuario.click(screen.getByRole('button', { name: 'Agregar escoba' }));

    expect(screen.getByText('Unidades: 3')).toBeInTheDocument();
    expect(screen.getByText('Total: 29700')).toBeInTheDocument();
    const guardado = JSON.parse(localStorage.getItem(CLAVE_CARRITO) as string) as {
      version: number;
      lineas: LineaCarrito[];
    };
    expect(guardado.version).toBe(1);
    expect(guardado.lineas).toEqual([{ ...ESCOBA, cantidad: 3, noDisponible: false }]);
    primero.unmount();

    renderizar();

    expect(screen.getByText('Unidades: 3')).toBeInTheDocument();
  });

  it('se sincroniza con otra pestaña mediante el evento storage', function () {
    renderizar();
    expect(screen.getByText('Unidades: 0')).toBeInTheDocument();

    const texto = serializarCarrito([{ ...ESCOBA, cantidad: 2, noDisponible: false }]);
    localStorage.setItem(CLAVE_CARRITO, texto);
    act(function () {
      window.dispatchEvent(new StorageEvent('storage', { key: CLAVE_CARRITO, newValue: texto }));
    });

    expect(screen.getByText('Unidades: 2')).toBeInTheDocument();

    localStorage.removeItem(CLAVE_CARRITO);
    act(function () {
      window.dispatchEvent(new StorageEvent('storage', { key: CLAVE_CARRITO, newValue: null }));
    });

    expect(screen.getByText('Líneas: 0')).toBeInTheDocument();
  });

  it('ignora el evento storage de otras claves', function () {
    renderizar();

    act(function () {
      window.dispatchEvent(new StorageEvent('storage', { key: 'otra.clave', newValue: '1' }));
    });

    expect(screen.getByText('Líneas: 0')).toBeInTheDocument();
  });

  it('revalidar consulta los ids del carrito, aplica los cambios y los devuelve', async function () {
    localStorage.setItem(
      CLAVE_CARRITO,
      serializarCarrito([{ ...ESCOBA, cantidad: 3, noDisponible: false }]),
    );
    listarSimulado.mockResolvedValue([
      { ...ESCOBA, precio: 10500, precioNormal: 10500, descuentoPorcentaje: null, disponible: 2 },
    ]);
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Revalidar' }));

    expect(await screen.findByText('Unidades: 2')).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenCalledWith([1]);
    expect(screen.getByText('Total: 21000')).toBeInTheDocument();
    expect(ultimosCambios).toEqual([
      { tipo: 'precio', nombre: 'Escoba plástica', anterior: 9900, nuevo: 10500 },
      { tipo: 'cantidad', nombre: 'Escoba plástica', cantidad: 2 },
    ]);
  });

  it('revalidar con el carrito vacío no consulta la api', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Revalidar' }));

    expect(listarSimulado).not.toHaveBeenCalled();
  });

  it('quitar la última línea borra la clave', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(screen.getByRole('button', { name: 'Agregar escoba' }));

    await usuario.click(screen.getByRole('button', { name: 'Quitar escoba' }));

    expect(localStorage.getItem(CLAVE_CARRITO)).toBeNull();
  });
});
