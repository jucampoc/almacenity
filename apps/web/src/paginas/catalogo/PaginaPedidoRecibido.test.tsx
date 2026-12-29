import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { PedidoCliente } from '@almacenity/tipos';
import { formatearPesos } from '../../utilidades/formato';
import { PaginaPedidoRecibido } from './PaginaPedidoRecibido';

const PEDIDO: PedidoCliente = {
  mayorista: false,
  id: 4,
  numero: 15,
  estado: 'pendiente',
  fecha: '2026-10-13T15:00:00.000Z',
  nota: 'Entregar en la tarde',
  total: 73700,
  lineas: [
    {
      varianteId: 1,
      codigo: 'P-001',
      nombre: 'Escoba plástica',
      variante: null,
      cantidad: 3,
      precioUnitario: 9900,
      subtotal: 29700,
    },
    {
      varianteId: 8,
      codigo: 'P-007',
      nombre: 'Toalla de baño',
      variante: 'Azul',
      cantidad: 2,
      precioUnitario: 22000,
      subtotal: 44000,
    },
  ],
};

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function renderizar(estado: unknown, numero = '15') {
  const enrutador = createMemoryRouter(
    [{ path: '/catalogo/pedido/:numero', Component: PaginaPedidoRecibido }],
    { initialEntries: [{ pathname: `/catalogo/pedido/${numero}`, state: estado }] },
  );
  render(<RouterProvider router={enrutador} />);
  return enrutador;
}

function comprobarEncabezadoYEnlaces() {
  expect(screen.getByRole('heading', { name: 'Pedido #15 recibido' })).toBeInTheDocument();
  expect(
    screen.getByText('La bodega revisará tu pedido y te confirmará la factura.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Seguir comprando' })).toHaveAttribute(
    'href',
    '/catalogo',
  );
  expect(screen.getByRole('link', { name: 'Ver mis pedidos' })).toHaveAttribute(
    'href',
    '/mis-pedidos/15',
  );
  expect(document.title).toBe('Pedido #15 · Almacenity');
}

describe('PaginaPedidoRecibido', function () {
  it('con el pedido en el estado de navegación muestra líneas, total y nota', function () {
    renderizar({ pedido: PEDIDO });

    comprobarEncabezadoYEnlaces();
    const detalle = screen.getByRole('region', { name: 'Detalle del pedido' });
    expect(normalizar(detalle.textContent)).toContain(normalizar(formatearPesos(73700)));
    const toalla = screen.getByRole('listitem', { name: 'Toalla de baño (Azul)' });
    expect(normalizar(toalla.textContent)).toContain(`2 × ${normalizar(formatearPesos(22000))}`);
    expect(normalizar(toalla.textContent)).toContain(normalizar(formatearPesos(44000)));
    expect(screen.getByRole('listitem', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(screen.getByText('Entregar en la tarde')).toBeInTheDocument();
  });

  it('sin estado (al recargar) muestra solo el número y los enlaces', function () {
    renderizar(null);

    comprobarEncabezadoYEnlaces();
    expect(screen.queryByRole('region', { name: 'Detalle del pedido' })).not.toBeInTheDocument();
  });

  it('con un estado de otra forma o de otro número no muestra el detalle', function () {
    renderizar({ pedido: { ...PEDIDO, numero: 99 } });

    comprobarEncabezadoYEnlaces();
    expect(screen.queryByRole('region', { name: 'Detalle del pedido' })).not.toBeInTheDocument();
  });

  it('con un estado inválido no muestra el detalle', function () {
    renderizar({ pedido: { numero: 15 } });

    expect(screen.queryByRole('region', { name: 'Detalle del pedido' })).not.toBeInTheDocument();
  });
});
