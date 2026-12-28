import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import type { AvisoSuscripcionPanel } from '@almacenity/tipos';
import { obtenerAvisoSuscripcion } from '../api/suscripcion';
import { crearSesion, type UsuarioDePrueba } from '../pruebas/sesion';
import { ContextoSesion } from '../sesion/contexto';
import { AvisoSuscripcion } from './AvisoSuscripcion';
import { consultarEstado, obtenerEstado } from '../pruebas/consultas';

vi.mock('../api/suscripcion', { spy: true });

const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Ana', rolPredeterminado: 'dueno' };
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Marta', rolPredeterminado: 'encargada' };

function renderizar(usuario: UsuarioDePrueba) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ContextoSesion value={crearSesion({ usuario })}>
        <AvisoSuscripcion />
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

describe('AvisoSuscripcion', function () {
  beforeEach(function () {
    vi.resetAllMocks();
  });

  it.each<[AvisoSuscripcionPanel['tipo'], string]>([
    ['vencimiento', 'Hoy vence tu suscripción a Almacenity'],
    ['inicio_gracia', 'Tu suscripción a Almacenity está vencida'],
    ['fin_gracia', 'Se acaba el plazo para pagar tu suscripción a Almacenity'],
    ['suspension', 'El servicio se suspendió por falta de pago'],
  ])('muestra el aviso de %s al Administrador', async function (tipo, titulo) {
    vi.mocked(obtenerAvisoSuscripcion).mockResolvedValue({
      aviso: { tipo, periodoDesde: '2026-12-05', graciaHasta: '2026-12-12' },
    });
    renderizar(DUENO);
    expect(await screen.findByRole('heading', { name: titulo })).toBeVisible();
    expect(obtenerEstado()).toHaveTextContent('5/12/2026');
  });

  it('sin aviso, o si la consulta falla, no muestra nada', async function () {
    vi.mocked(obtenerAvisoSuscripcion).mockResolvedValueOnce({ aviso: null });
    renderizar(DUENO);
    vi.mocked(obtenerAvisoSuscripcion).mockRejectedValueOnce(new Error('sin red'));
    renderizar(DUENO);
    await waitFor(function () {
      expect(obtenerAvisoSuscripcion).toHaveBeenCalledTimes(2);
    });
    expect(consultarEstado()).not.toBeInTheDocument();
  });

  it('no lo consulta para el resto del personal', function () {
    renderizar(ENCARGADA);
    expect(obtenerAvisoSuscripcion).not.toHaveBeenCalled();
  });
});
