import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ConfiguracionMayorista, EnlacesTienda } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerEnlacesTienda } from '../../api/enlaces';
import {
  guardarConfiguracionMayorista,
  obtenerConfiguracionMayorista,
  renovarEnlaceMayorista,
} from '../../api/mayorista';
import { renderizarComo } from '../../pruebas/catalogo';
import type { RolDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/enlaces', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/enlaces')>();
  return { ...original, obtenerEnlacesTienda: vi.fn() };
});
vi.mock('../../api/mayorista', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/mayorista')>();
  return {
    ...original,
    guardarConfiguracionMayorista: vi.fn(),
    obtenerConfiguracionMayorista: vi.fn(),
    renovarEnlaceMayorista: vi.fn(),
  };
});

const CODIGO = 'a'.repeat(32);
const CODIGO_NUEVO = 'b'.repeat(32);
const TIENDA = 'https://supertoys.almacenity.com';
const ENLACES: EnlacesTienda = {
  subdominio: 'supertoys',
  tienda: TIENDA,
  codigoMayorista: CODIGO,
  categorias: [],
};
const APAGADO: ConfiguracionMayorista = {
  activo: false,
  codigo: null,
  descuentoPorcentaje: null,
  compraMinima: null,
  productosConPrecio: 0,
};
const ACTIVO: ConfiguracionMayorista = {
  activo: true,
  codigo: CODIGO,
  descuentoPorcentaje: 15,
  compraMinima: 200000,
  productosConPrecio: 2,
};

const guardar = vi.mocked(guardarConfiguracionMayorista);

function abrir(configuracion: ConfiguracionMayorista, rol: RolDePrueba = 'dueno') {
  vi.mocked(obtenerConfiguracionMayorista).mockResolvedValue(configuracion);
  return renderizarComo(
    { id: 4, nombre: 'Cuenta Ficticia', rolPredeterminado: rol },
    '/enlaces/mayorista',
  );
}

describe('PaginaMayorista', function () {
  beforeEach(function () {
    vi.clearAllMocks();
    vi.mocked(obtenerEnlacesTienda).mockResolvedValue(ENLACES);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async function () {
        return new Response(null, { status: 503 });
      }),
    );
  });

  afterEach(function () {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('se activa con un descuento general, sin compra mínima, y muestra el enlace', async function () {
    const usuario = userEvent.setup();
    guardar.mockResolvedValue({ ...ACTIVO, compraMinima: null });
    abrir(APAGADO);

    await usuario.click(await screen.findByLabelText('Activar el catálogo mayorista'));
    await usuario.type(screen.getByLabelText('Descuento general (opcional)'), '15');
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('El catálogo mayorista se guardó.')).toBeInTheDocument();
    expect(guardar.mock.calls[0][0]).toEqual({
      activo: true,
      descuentoPorcentaje: 15,
      compraMinima: null,
    });
    expect(
      await screen.findByRole('link', { name: `${TIENDA}/mayorista/${CODIGO}` }),
    ).toBeInTheDocument();
  });

  it('muestra lo guardado y permite quitar la compra mínima', async function () {
    const usuario = userEvent.setup();
    guardar.mockResolvedValue({ ...ACTIVO, compraMinima: null });
    abrir(ACTIVO);

    const minimo = await screen.findByLabelText('Compra mínima (opcional)');
    expect(minimo).toHaveValue('200.000');
    expect(screen.getByText(/^2 productos usan su precio propio/)).toBeInTheDocument();
    await usuario.clear(minimo);
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(function () {
      expect(guardar.mock.calls[0]?.[0]).toEqual({
        activo: true,
        descuentoPorcentaje: 15,
        compraMinima: null,
      });
    });
  });

  it('no envía valores que no entiende', async function () {
    const usuario = userEvent.setup();
    abrir(APAGADO);

    await usuario.type(await screen.findByLabelText('Descuento general (opcional)'), '150');
    await usuario.type(screen.getByLabelText('Compra mínima (opcional)'), 'mucho');
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText(/Escribe un porcentaje entre 0 y 100/)).toBeInTheDocument();
    expect(screen.getByText(/Escribe un monto válido/)).toBeInTheDocument();
    expect(guardar).not.toHaveBeenCalled();
  });

  it('cambia el enlace solo después de confirmar', async function () {
    const usuario = userEvent.setup();
    vi.mocked(renovarEnlaceMayorista).mockRejectedValueOnce(new ErrorApi(500, ['Falló']));
    vi.mocked(renovarEnlaceMayorista).mockResolvedValueOnce({ ...ACTIVO, codigo: CODIGO_NUEVO });
    abrir(ACTIVO);
    const fila = await screen.findByRole('group', { name: 'Cambiar el enlace' });

    await usuario.click(within(fila).getByRole('button', { name: 'Cambiar' }));
    expect(within(fila).getByText('El enlace actual dejará de abrir')).toBeInTheDocument();
    expect(renovarEnlaceMayorista).not.toHaveBeenCalled();
    await usuario.click(within(fila).getByRole('button', { name: 'Cambiar enlace' }));
    expect(await within(fila).findByText('Falló')).toBeInTheDocument();
    await usuario.click(within(fila).getByRole('button', { name: 'Cambiar enlace' }));

    expect(
      await screen.findByRole('link', { name: `${TIENDA}/mayorista/${CODIGO_NUEVO}` }),
    ).toBeInTheDocument();
    expect(within(fila).getByText(/El enlace cambió/)).toBeInTheDocument();
  });

  it('un empleado no la abre ni consulta la configuración', async function () {
    abrir(ACTIVO, 'encargada');

    await waitFor(function () {
      expect(screen.queryByRole('heading', { name: 'Catálogo mayorista' })).toBeNull();
    });
    expect(obtenerConfiguracionMayorista).not.toHaveBeenCalled();
  });
});
