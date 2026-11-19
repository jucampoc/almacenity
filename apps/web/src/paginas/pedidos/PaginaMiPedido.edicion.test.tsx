import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { DetallePedidoCliente, VarianteCarrito } from '@almacenity/tipos';
import { listarCatalogo, listarVariantesCarrito } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import {
  cancelarMiPedido,
  editarMiPedido,
  listarMisPedidos,
  obtenerMiPedido,
} from '../../api/ventas';
import { crearPagina, crearProductoCatalogo, renderizarComo } from '../../pruebas/catalogo';
import { CLIENTE, crearDetalle, crearPaginaPedidos } from '../../pruebas/pedidos';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    obtenerMiPedido: vi.fn(),
    editarMiPedido: vi.fn(),
    cancelarMiPedido: vi.fn(),
    listarMisPedidos: vi.fn(),
  };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn(), listarCatalogo: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerMiPedido);
const editarSimulado = vi.mocked(editarMiPedido);
const cancelarSimulado = vi.mocked(cancelarMiPedido);
const variantesSimulado = vi.mocked(listarVariantesCarrito);
const catalogoSimulado = vi.mocked(listarCatalogo);
vi.mocked(listarMisPedidos).mockResolvedValue(crearPaginaPedidos([]));

const VERSION = '2026-10-13T15:00:00.000Z';
const CANASTA = crearProductoCatalogo({
  id: 5,
  codigo: 'P-005',
  nombre: 'Canasta organizadora',
  precio: 15000,
  disponible: 20,
  varianteId: 5,
  fotoPrincipal: null,
});

function variante(varianteId: number, cambios: Partial<VarianteCarrito>): VarianteCarrito {
  return {
    varianteId,
    productoId: varianteId * 10,
    codigo: `P-${varianteId}`,
    nombre: `Producto ${varianteId}`,
    variante: null,
    codigoVariante: null,
    precio: 1000,
    precioNormal: 1000,
    descuentoPorcentaje: null,
    disponible: 10,
    fotoMiniatura: null,
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

async function abrir(detalle: DetallePedidoCliente = crearDetalle()) {
  obtenerSimulado.mockResolvedValue(detalle);
  renderizarComo(CLIENTE, '/mis-pedidos/7');
  await screen.findByRole('heading', { name: 'Pedido #7' });
}

async function abrirEdicion(usuario: UserEvent) {
  await abrir();
  await usuario.click(screen.getByRole('button', { name: 'Editar pedido' }));
  return screen.findByRole('form', { name: 'Editar pedido' });
}

function linea(nombre: string) {
  return screen.getByRole('listitem', { name: nombre });
}

describe('PaginaMiPedido: editar y cancelar', function () {
  beforeEach(function () {
    localStorage.clear();
    obtenerSimulado.mockReset();
    editarSimulado.mockReset();
    cancelarSimulado.mockReset();
    variantesSimulado.mockReset();
    catalogoSimulado.mockReset();
    variantesSimulado.mockResolvedValue([
      variante(1, { codigo: 'P-001', nombre: 'Escoba plástica', precio: 10500, disponible: 37 }),
      variante(8, {
        codigo: 'P-007',
        nombre: 'Toalla de baño',
        variante: 'Azul',
        codigoVariante: 'TOA-AZ',
        precio: 22000,
        disponible: 1,
      }),
    ]);
    catalogoSimulado.mockResolvedValue(crearPagina([CANASTA]));
  });

  it('un pedido pendiente ofrece editar y cancelar', async function () {
    await abrir();

    expect(screen.getByRole('button', { name: 'Editar pedido' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument();
    expect(screen.queryByText('Este pedido ya no se puede modificar.')).not.toBeInTheDocument();
  });

  it.each(['facturado', 'empacado', 'entregado', 'cancelado'] as const)(
    'un pedido %s no ofrece editar ni cancelar',
    async function (estado) {
      await abrir(crearDetalle({ estado }));

      expect(screen.getByText('Este pedido ya no se puede modificar.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Editar pedido' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
    },
  );

  it('el editor muestra el precio copiado y como máximo lo actual más lo disponible', async function () {
    const usuario = userEvent.setup();
    await abrirEdicion(usuario);

    expect(variantesSimulado).toHaveBeenCalledWith([1, 8]);
    expect(normalizar(linea('Escoba plástica').textContent)).toContain(
      normalizar(`Precio de tu pedido: ${formatearPesos(9900)} c/u · Hasta 40`),
    );
    expect(normalizar(linea('Toalla de baño (Azul)').textContent)).toContain('Hasta 3');
    const sumarToalla = screen.getByRole('button', {
      name: 'Sumar uno a cantidad de toalla de baño (azul)',
    });
    await usuario.click(sumarToalla);
    expect(screen.getByLabelText('Cantidad de Toalla de baño (Azul)')).toHaveValue('3');
    expect(sumarToalla).toBeDisabled();
  });

  it('guarda líneas con el precio copiado o vigente, la nota y la versión, y muestra "Cambios guardados"', async function () {
    const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const usuario = userEvent.setup();
    const formulario = await abrirEdicion(usuario);
    await usuario.click(
      within(formulario).getByRole('button', { name: 'Sumar uno a cantidad de escoba plástica' }),
    );
    await usuario.type(within(formulario).getByLabelText('Buscar producto'), 'canasta');
    await usuario.click(
      await screen.findByRole('button', { name: 'Agregar Canasta organizadora' }),
    );
    expect(normalizar(linea('Canasta organizadora').textContent)).toContain(
      normalizar(`${formatearPesos(15000)} c/u · Disponible: 20`),
    );
    const nota = within(formulario).getByLabelText('Indicaciones para la bodega (opcional)');
    await usuario.clear(nota);
    await usuario.type(nota, 'Llamar al llegar');
    const actualizado = crearDetalle({
      nota: 'Llamar al llegar',
      version: '2026-10-13T16:00:00.000Z',
      total: 4 * 9900 + 44000 + 15000,
      lineas: [
        ...crearDetalle().lineas.map(function (fila) {
          return fila.varianteId === 1 ? { ...fila, cantidad: 4, subtotal: 39600 } : fila;
        }),
        {
          varianteId: 5,
          codigo: 'P-005',
          nombre: 'Canasta organizadora',
          variante: null,
          cantidad: 1,
          precioUnitario: 15000,
          subtotal: 15000,
        },
      ],
    });
    editarSimulado.mockResolvedValue(actualizado);

    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));

    expect(editarSimulado).toHaveBeenCalledWith(7, {
      lineas: [
        { varianteId: 1, cantidad: 4, precioEsperado: 9900 },
        { varianteId: 8, cantidad: 2, precioEsperado: 22000 },
        { varianteId: 5, cantidad: 1, precioEsperado: 15000 },
      ],
      nota: 'Llamar al llegar',
      versionEsperada: VERSION,
    });
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Editar pedido' })).not.toBeInTheDocument();
    expect(linea('Canasta organizadora')).toBeInTheDocument();
    expect(screen.getByText('Llamar al llegar')).toBeInTheDocument();
    expect(invalidar).toHaveBeenCalled();
    invalidar.mockRestore();
  });

  it('"Cancelar edición" cierra el editor sin guardar', async function () {
    const usuario = userEvent.setup();
    await abrirEdicion(usuario);

    await usuario.click(screen.getByRole('button', { name: 'Cancelar edición' }));

    expect(screen.queryByRole('form', { name: 'Editar pedido' })).not.toBeInTheDocument();
    expect(editarSimulado).not.toHaveBeenCalled();
  });

  it('un 409 de versión reemplaza los datos por el pedido actual y cierra la edición', async function () {
    const usuario = userEvent.setup();
    const formulario = await abrirEdicion(usuario);
    const actual = crearDetalle({
      version: '2026-10-13T17:00:00.000Z',
      nota: 'Cambiada desde otro celular',
      lineas: [crearDetalle().lineas[0]],
    });
    editarSimulado.mockRejectedValue(
      new ErrorApi(409, ['El pedido cambió'], {
        statusCode: 409,
        message: 'El pedido cambió mientras lo editabas. Recárgalo para ver la versión actual.',
        error: 'Conflict',
        pedido: actual,
      }),
    );

    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El pedido cambió mientras lo editabas.',
    );
    expect(screen.queryByRole('form', { name: 'Editar pedido' })).not.toBeInTheDocument();
    expect(screen.getByText('Cambiada desde otro celular')).toBeInTheDocument();
    expect(
      screen.queryByRole('listitem', { name: 'Toalla de baño (Azul)' }),
    ).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Editar pedido' }));
    await usuario.click(
      within(await screen.findByRole('form', { name: 'Editar pedido' })).getByRole('button', {
        name: 'Guardar cambios',
      }),
    );
    expect(editarSimulado.mock.calls[1][1].versionEsperada).toBe('2026-10-13T17:00:00.000Z');
  });

  it('un 409 de stock recorta la cantidad y conserva lo editado', async function () {
    const usuario = userEvent.setup();
    const formulario = await abrirEdicion(usuario);
    await usuario.click(
      within(formulario).getByRole('button', {
        name: 'Sumar uno a cantidad de toalla de baño (azul)',
      }),
    );
    const nota = within(formulario).getByLabelText('Indicaciones para la bodega (opcional)');
    await usuario.clear(nota);
    await usuario.type(nota, 'Nota editada');
    editarSimulado.mockRejectedValue(
      new ErrorApi(409, ['Algunos productos no tienen stock suficiente'], {
        statusCode: 409,
        message: 'Algunos productos no tienen stock suficiente',
        error: 'Conflict',
        lineas: [
          {
            varianteId: 8,
            nombre: 'Toalla de baño (Azul)',
            solicitado: 1,
            disponible: 0,
            motivo: 'stock',
          },
        ],
      }),
    );

    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));

    const aviso = await within(formulario).findByRole('alert');
    expect(aviso).toHaveTextContent('Toalla de baño (Azul): pediste 1, hay 0');
    expect(screen.getByLabelText('Cantidad de Toalla de baño (Azul)')).toHaveValue('2');
    expect(nota).toHaveValue('Nota editada');
    expect(screen.getByRole('form', { name: 'Editar pedido' })).toBeInTheDocument();
  });

  it('un 409 de estado muestra el mensaje y recarga el pedido', async function () {
    const usuario = userEvent.setup();
    const formulario = await abrirEdicion(usuario);
    editarSimulado.mockRejectedValue(
      new ErrorApi(409, ['Este pedido ya fue facturado y no se puede editar']),
    );
    obtenerSimulado.mockResolvedValue(crearDetalle({ estado: 'facturado' }));

    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este pedido ya fue facturado y no se puede editar',
    );
    expect(await screen.findByText('Este pedido ya no se puede modificar.')).toBeInTheDocument();
    expect(obtenerSimulado).toHaveBeenCalledTimes(2);
  });

  describe('cancelar', function () {
    it('sin motivo envía solo la versión y muestra "Pedido cancelado"', async function () {
      const usuario = userEvent.setup();
      cancelarSimulado.mockResolvedValue(
        crearDetalle({
          estado: 'cancelado',
          version: '2026-10-13T18:00:00.000Z',
          cancelacion: { motivo: null, fecha: '2026-10-13T18:00:00.000Z', canceladoPor: 'cliente' },
        }),
      );
      await abrir();

      await usuario.click(screen.getByRole('button', { name: 'Cancelar pedido' }));
      const dialogo = screen.getByRole('alertdialog');
      expect(within(dialogo).getByText('Opcional · 0/300')).toBeInTheDocument();
      await usuario.click(within(dialogo).getByRole('button', { name: 'Confirmar cancelación' }));

      expect(cancelarSimulado).toHaveBeenCalledWith(7, { versionEsperada: VERSION });
      expect(await screen.findByText('Pedido cancelado')).toBeInTheDocument();
      expect(screen.getByText(/Cancelado por ti/)).toBeInTheDocument();
      expect(screen.getByText('Este pedido ya no se puede modificar.')).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('con motivo lo envía recortado', async function () {
      const usuario = userEvent.setup();
      cancelarSimulado.mockResolvedValue(crearDetalle({ estado: 'cancelado' }));
      await abrir();

      await usuario.click(screen.getByRole('button', { name: 'Cancelar pedido' }));
      await usuario.type(screen.getByLabelText('¿Por qué lo cancelas?'), '  Ya no lo necesito ');
      await usuario.click(screen.getByRole('button', { name: 'Confirmar cancelación' }));

      expect(cancelarSimulado).toHaveBeenCalledWith(7, {
        motivo: 'Ya no lo necesito',
        versionEsperada: VERSION,
      });
    });

    it('"Volver" cierra la confirmación sin cancelar', async function () {
      const usuario = userEvent.setup();
      await abrir();

      await usuario.click(screen.getByRole('button', { name: 'Cancelar pedido' }));
      await usuario.click(screen.getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(cancelarSimulado).not.toHaveBeenCalled();
    });

    it('un error de red deja la confirmación abierta con el motivo', async function () {
      const usuario = userEvent.setup();
      cancelarSimulado.mockRejectedValue(new TypeError('Failed to fetch'));
      await abrir();

      await usuario.click(screen.getByRole('button', { name: 'Cancelar pedido' }));
      await usuario.type(screen.getByLabelText('¿Por qué lo cancelas?'), 'Me equivoqué');
      await usuario.click(screen.getByRole('button', { name: 'Confirmar cancelación' }));

      expect(await screen.findByText('No se pudo conectar con el servidor')).toBeInTheDocument();
      await waitFor(function () {
        expect(screen.getByLabelText('¿Por qué lo cancelas?')).toHaveValue('Me equivoqué');
      });
    });
  });
});
