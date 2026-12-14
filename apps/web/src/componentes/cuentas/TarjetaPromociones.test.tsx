import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EstadoPromociones } from '@almacenity/tipos';
import { autorizarPromociones, consultarPromociones, retirarPromociones } from '../../api/compra';
import { TarjetaPromociones } from './TarjetaPromociones';

vi.mock('../../api/compra', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/compra')>();
  return {
    ...original,
    consultarPromociones: vi.fn(),
    autorizarPromociones: vi.fn(),
    retirarPromociones: vi.fn(),
  };
});

const SIN_AUTORIZAR: EstadoPromociones = {
  texto: { canal: 'correo', version: 'p-1', url: 'https://textos.prueba/p' },
  autorizada: false,
  version: null,
  otorgadaEn: null,
};
const AUTORIZADA: EstadoPromociones = {
  ...SIN_AUTORIZAR,
  autorizada: true,
  version: 'p-1',
  otorgadaEn: '2027-01-15T15:00:00.000Z',
};

it('autoriza con la versión mostrada y permite retirar', async function () {
  vi.mocked(consultarPromociones).mockResolvedValue(SIN_AUTORIZAR);
  vi.mocked(autorizarPromociones).mockResolvedValue(AUTORIZADA);
  vi.mocked(retirarPromociones).mockResolvedValue(SIN_AUTORIZAR);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TarjetaPromociones className="" />
    </QueryClientProvider>,
  );

  await userEvent.click(await screen.findByRole('button', { name: /^Recibir promociones/ }));
  await userEvent.click(await screen.findByRole('button', { name: /^Dejar de recibir/ }));

  expect(autorizarPromociones).toHaveBeenCalledWith('p-1');
  expect(retirarPromociones).toHaveBeenCalledOnce();
  expect(await screen.findByRole('button', { name: /^Recibir promociones/ })).toBeVisible();
});
