import { screen } from '@testing-library/react';
import type { PaginaBienvenidaPublica } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerBienvenidaPublica } from '../../api/enlaces';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/enlaces', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/enlaces')>();
  return { ...original, obtenerBienvenidaPublica: vi.fn() };
});

const PAGINA: PaginaBienvenidaPublica = {
  nombre: 'Super Toys',
  logoUrl: '/api/archivos/empresas/7/logos/7/a.webp',
  color: '#ffeb3b',
  mostrarCatalogo: true,
  enlaces: [{ red: 'whatsapp', titulo: 'WhatsApp', url: 'https://wa.me/573001234567' }],
};

describe('PaginaBienvenida', function () {
  it('muestra sin sesión el logo, el catálogo y los enlaces con el color de la empresa', async function () {
    vi.mocked(obtenerBienvenidaPublica).mockResolvedValue(PAGINA);
    renderizarComo(null, '/bienvenida');

    expect(await screen.findByRole('heading', { name: 'Super Toys' })).toBeInTheDocument();
    expect(screen.getByAltText('Logo de Super Toys')).toHaveAttribute('src', PAGINA.logoUrl);
    const catalogo = screen.getByRole('link', { name: 'Ver el catálogo' });
    expect(catalogo).toHaveAttribute('href', '/catalogo');
    expect(catalogo).toHaveStyle({ backgroundColor: '#000000', color: '#ffeb3b' });
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp' });
    expect(whatsapp).toHaveAttribute('href', 'https://wa.me/573001234567');
    expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer');
    expect(document.title).toBe('Super Toys · Almacenity');
  });

  it('si la empresa no existe, lo dice', async function () {
    vi.mocked(obtenerBienvenidaPublica).mockRejectedValue(
      new ErrorApi(404, ['La empresa no existe']),
    );
    renderizarComo(null, '/bienvenida');

    expect(await screen.findByText('La empresa no existe')).toBeInTheDocument();
  });
});
