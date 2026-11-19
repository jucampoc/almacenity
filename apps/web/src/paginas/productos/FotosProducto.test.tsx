import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FotoProducto, ProductoDetalleConCostos } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { eliminarFoto, marcarFotoPrincipal, subirFoto } from '../../api/inventario';
import { FotosProducto } from './FotosProducto';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    subirFoto: vi.fn(),
    marcarFotoPrincipal: vi.fn(),
    eliminarFoto: vi.fn(),
  };
});

const subirFotoSimulado = vi.mocked(subirFoto);
const marcarFotoPrincipalSimulado = vi.mocked(marcarFotoPrincipal);
const eliminarFotoSimulado = vi.mocked(eliminarFoto);

function crearFoto(id: number, cambios: Partial<FotoProducto> = {}): FotoProducto {
  return {
    id,
    url: `/api/archivos/productos/7/${id}.webp`,
    urlMiniatura: `/api/archivos/productos/7/${id}-miniatura.webp`,
    principal: false,
    varianteId: null,
    ...cambios,
  };
}

function crearProducto(cambios: Partial<ProductoDetalleConCostos> = {}): ProductoDetalleConCostos {
  return {
    id: 7,
    codigo: 'P-007',
    nombre: 'Toalla',
    descripcion: null,
    precioProgramado: null,
    categoria: { id: 3, nombre: 'Hogar' },
    ubicacion: null,
    precioVigente: 22000,
    descuentoPorcentaje: null,
    precioFinal: 22000,
    manejaVariantes: false,
    activo: true,
    stockDisponibleTotal: 10,
    bajoMinimo: false,
    fotoPrincipal: null,
    variantes: [],
    fotos: [],
    creadoEn: '2026-10-06T12:00:00.000Z',
    ...cambios,
  };
}

function crearArchivo(nombre: string, tamano = 1024): File {
  return new File([new Uint8Array(tamano)], nombre, { type: 'image/jpeg' });
}

function renderizar(producto: ProductoDetalleConCostos) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  render(
    <QueryClientProvider client={clienteConsultas}>
      <FotosProducto producto={producto} />
    </QueryClientProvider>,
  );
  return { invalidar };
}

function estadoDe(nombre: string): string {
  const lista = screen.getByRole('list', { name: 'Subidas' });
  const fila = within(lista).getByText(nombre).parentElement as HTMLElement;
  return fila.lastElementChild?.textContent ?? '';
}

function fotosConCantidad(cantidad: number): FotoProducto[] {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    return crearFoto(indice + 1, { principal: indice === 0 });
  });
}

describe('FotosProducto', function () {
  beforeEach(function () {
    subirFotoSimulado.mockReset();
    marcarFotoPrincipalSimulado.mockReset();
    eliminarFotoSimulado.mockReset();
    subirFotoSimulado.mockResolvedValue(crearFoto(99));
  });

  it('muestra la principal primero con su etiqueta y el nombre de la variante', async function () {
    renderizar(
      crearProducto({
        manejaVariantes: true,
        variantes: [
          {
            id: 21,
            nombre: 'Azul',
            codigo: null,
            stockActual: 0,
            stockReservado: 0,
            stockDisponible: 0,
            stockMinimo: 0,
            costoPromedio: 0,
            activo: true,
          },
        ],
        fotos: [crearFoto(2, { principal: true }), crearFoto(1, { varianteId: 21 })],
      }),
    );

    const tarjetas = screen.getAllByRole('listitem', { name: /^Foto \d/ });
    expect(tarjetas).toHaveLength(2);
    expect(within(tarjetas[0]).getByText('Principal')).toBeInTheDocument();
    expect(within(tarjetas[0]).queryByRole('button', { name: 'Hacer principal' })).toBeNull();
    expect(within(tarjetas[1]).getByText('Azul')).toBeInTheDocument();
    expect(within(tarjetas[1]).getByRole('img')).toHaveAttribute(
      'src',
      '/api/archivos/productos/7/1-miniatura.webp',
    );
    expect(screen.getByText('2 de 10 fotos')).toBeInTheDocument();
  });

  it('sin fotos invita a agregar la primera', function () {
    renderizar(crearProducto());

    expect(screen.getByText(/la primera foto será la principal del catálogo/)).toBeInTheDocument();
    expect(screen.getByText('0 de 10 fotos')).toBeInTheDocument();
  });

  it('sube 2 archivos en orden, muestra los estados y termina en Lista', async function () {
    let terminarPrimera: (foto: FotoProducto) => void = function () {};
    subirFotoSimulado.mockReturnValueOnce(
      new Promise(function (resolver) {
        terminarPrimera = resolver;
      }),
    );
    const { invalidar } = renderizar(crearProducto());
    const primera = crearArchivo('primera.jpg');
    const segunda = crearArchivo('segunda.jpg');

    await userEvent.upload(screen.getByLabelText('Elegir fotos'), [primera, segunda]);

    await waitFor(function () {
      expect(estadoDe('primera.jpg')).toBe('Subiendo…');
    });
    expect(estadoDe('segunda.jpg')).toBe('En espera');
    expect(screen.getByRole('button', { name: 'Agregar fotos' })).toBeDisabled();

    terminarPrimera(crearFoto(50));

    await waitFor(function () {
      expect(estadoDe('segunda.jpg')).toBe('Lista');
    });
    expect(estadoDe('primera.jpg')).toBe('Lista');
    expect(subirFotoSimulado.mock.calls).toEqual([
      [7, primera, undefined],
      [7, segunda, undefined],
    ]);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
    expect((screen.getByLabelText('Elegir fotos') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Agregar fotos' })).toBeEnabled();
  });

  it('si falla el primero, sube el segundo y muestra el error de la api', async function () {
    subirFotoSimulado.mockRejectedValueOnce(
      new ErrorApi(400, ['El archivo no es una imagen válida (JPEG, PNG o WebP)']),
    );
    renderizar(crearProducto());

    await userEvent.upload(screen.getByLabelText('Elegir fotos'), [
      crearArchivo('mala.jpg'),
      crearArchivo('buena.jpg'),
    ]);

    await waitFor(function () {
      expect(estadoDe('buena.jpg')).toBe('Lista');
    });
    expect(estadoDe('mala.jpg')).toBe(
      'Error: El archivo no es una imagen válida (JPEG, PNG o WebP)',
    );
    expect(subirFotoSimulado).toHaveBeenCalledTimes(2);
  });

  it('rechaza un archivo que no es JPG, PNG ni WebP', async function () {
    const usuario = userEvent.setup({ applyAccept: false });
    renderizar(crearProducto());

    await usuario.upload(
      screen.getByLabelText('Elegir fotos'),
      new File(['x'], 'doc.pdf', { type: 'application/pdf' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'doc.pdf: el formato debe ser JPG, PNG o WebP',
    );
    expect(subirFoto).not.toHaveBeenCalled();
  });

  it('descarta un archivo de más de 10 MB sin llamar a la api', async function () {
    renderizar(crearProducto());

    await userEvent.upload(
      screen.getByLabelText('Elegir fotos'),
      crearArchivo('enorme.jpg', 10 * 1024 * 1024 + 1),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('enorme.jpg: pesa más de 10 MB');
    expect(subirFotoSimulado).not.toHaveBeenCalled();
  });

  it('con 9 fotos, de 3 archivos sube solo 1 y avisa de los otros 2', async function () {
    renderizar(crearProducto({ fotos: fotosConCantidad(9) }));

    await userEvent.upload(screen.getByLabelText('Elegir fotos'), [
      crearArchivo('a.jpg'),
      crearArchivo('b.jpg'),
      crearArchivo('c.jpg'),
    ]);

    await waitFor(function () {
      expect(estadoDe('a.jpg')).toBe('Lista');
    });
    const aviso = screen.getByRole('alert');
    expect(aviso).toHaveTextContent('b.jpg: supera el máximo de 10 fotos por producto');
    expect(aviso).toHaveTextContent('c.jpg: supera el máximo de 10 fotos por producto');
    expect(subirFotoSimulado).toHaveBeenCalledTimes(1);
  });

  it('con 10 fotos, el botón Agregar fotos está deshabilitado', function () {
    renderizar(crearProducto({ fotos: fotosConCantidad(10) }));

    expect(screen.getByRole('button', { name: 'Agregar fotos' })).toBeDisabled();
    expect(screen.getByText('10 de 10 fotos')).toBeInTheDocument();
  });

  it('con variantes, el selector envía el varianteId', async function () {
    const usuario = userEvent.setup();
    renderizar(
      crearProducto({
        manejaVariantes: true,
        variantes: [
          {
            id: 21,
            nombre: 'Azul',
            codigo: null,
            stockActual: 0,
            stockReservado: 0,
            stockDisponible: 0,
            stockMinimo: 0,
            costoPromedio: 0,
            activo: true,
          },
        ],
      }),
    );
    const archivo = crearArchivo('azul.jpg');

    expect(screen.getByLabelText('Asociar a variante')).toHaveValue('');
    await usuario.selectOptions(screen.getByLabelText('Asociar a variante'), 'Azul');
    await usuario.upload(screen.getByLabelText('Elegir fotos'), archivo);

    await waitFor(function () {
      expect(subirFotoSimulado).toHaveBeenCalledWith(7, archivo, 21);
    });
  });

  it('Hacer principal llama a la api', async function () {
    marcarFotoPrincipalSimulado.mockResolvedValue(crearFoto(1, { principal: true }));
    const { invalidar } = renderizar(
      crearProducto({ fotos: [crearFoto(2, { principal: true }), crearFoto(1)] }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Hacer principal' }));

    await waitFor(function () {
      expect(marcarFotoPrincipalSimulado).toHaveBeenCalledWith(7, 1);
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
  });

  it('eliminar pide confirmación; Cancelar no borra y Confirmar sí', async function () {
    eliminarFotoSimulado.mockResolvedValue(undefined);
    const usuario = userEvent.setup();
    renderizar(crearProducto({ fotos: [crearFoto(2, { principal: true })] }));
    const tarjeta = screen.getByRole('listitem', { name: /^Foto 1/ });

    await usuario.click(within(tarjeta).getByRole('button', { name: 'Eliminar' }));
    expect(within(tarjeta).getByText('¿Eliminar esta foto?')).toBeInTheDocument();
    await usuario.click(within(tarjeta).getByRole('button', { name: 'Cancelar' }));
    expect(eliminarFotoSimulado).not.toHaveBeenCalled();
    expect(within(tarjeta).queryByText('¿Eliminar esta foto?')).toBeNull();

    await usuario.click(within(tarjeta).getByRole('button', { name: 'Eliminar' }));
    await usuario.click(within(tarjeta).getByRole('button', { name: 'Confirmar' }));

    await waitFor(function () {
      expect(eliminarFotoSimulado).toHaveBeenCalledWith(7, 2);
    });
  });

  it('muestra el error de la api al eliminar', async function () {
    eliminarFotoSimulado.mockRejectedValue(
      new ErrorApi(404, ['La foto no existe en este producto']),
    );
    const usuario = userEvent.setup();
    renderizar(crearProducto({ fotos: [crearFoto(2, { principal: true })] }));

    await usuario.click(screen.getByRole('button', { name: 'Eliminar' }));
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La foto no existe en este producto',
    );
  });

  it('abre la foto grande y la cierra con el botón y con Escape', async function () {
    const usuario = userEvent.setup();
    renderizar(crearProducto({ fotos: [crearFoto(2, { principal: true })] }));

    await usuario.click(screen.getByRole('button', { name: 'Ver foto 1 de Toalla' }));
    const dialogo = screen.getByRole('dialog', { name: 'Foto 1 de Toalla' });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(within(dialogo).getByRole('img')).toHaveAttribute(
      'src',
      '/api/archivos/productos/7/2.webp',
    );
    expect(within(dialogo).getByRole('button', { name: 'Cerrar' })).toHaveFocus();

    await usuario.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await usuario.click(screen.getByRole('button', { name: 'Ver foto 1 de Toalla' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    await usuario.click(screen.getByRole('button', { name: 'Ver foto 1 de Toalla' }));
    await usuario.click(screen.getByRole('button', { name: 'Cerrar foto' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
