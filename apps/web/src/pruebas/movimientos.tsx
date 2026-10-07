import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { PaginaMovimientos } from '../paginas/movimientos/PaginaMovimientos';

export function renderizarMovimientos(ruta: string) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  const enrutador = createMemoryRouter([{ path: '/movimientos', Component: PaginaMovimientos }], {
    initialEntries: [ruta],
  });
  const resultado = render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
  return { ...resultado, invalidar, enrutador };
}

export async function agregarProducto(
  usuario: ReturnType<typeof userEvent.setup>,
  busqueda: string,
  nombre: RegExp,
  variante?: RegExp,
) {
  await usuario.type(screen.getByLabelText('Agregar producto'), busqueda);
  const resultados = await screen.findByRole('list', { name: 'Resultados de la búsqueda' });
  await usuario.click(within(resultados).getByRole('button', { name: nombre }));
  if (variante) {
    const variantes = await screen.findByRole('list', { name: /^Variantes de/ });
    await usuario.click(within(variantes).getByRole('button', { name: variante }));
  }
}

export function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}
