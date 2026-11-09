import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { VentasRepository } from '../ventas.repository';
import { MENSAJE_PEDIDO_INEXISTENTE } from '../ventas.service';
import { EmpaqueRepository } from './empaque.repository';
import { EmpaqueService, MENSAJE_PEDIDO_NO_EMPACABLE, POR_PAGINA_EMPAQUE } from './empaque.service';

const UBICACION = { id: 3, cuarto: 'Cuarto 1', caja: 'Caja 2' };

function crearFila() {
  return {
    numero: 15,
    creadoEn: new Date('2026-11-01T15:00:00.000Z'),
    nota: 'Empacar aparte',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    detalles: [
      {
        varianteId: 10,
        cantidad: 2,
        variante: {
          nombre: 'Azul',
          codigo: 'T-AZ',
          producto: {
            codigo: 'P-007',
            nombre: 'Toalla',
            manejaVariantes: true,
            ubicacion: UBICACION,
          },
        },
      },
      {
        varianteId: 11,
        cantidad: 1,
        variante: {
          nombre: 'Única',
          codigo: null,
          producto: {
            codigo: 'P-001',
            nombre: 'Escoba',
            manejaVariantes: false,
            ubicacion: null,
          },
        },
      },
    ],
  };
}

describe('EmpaqueService', function () {
  let servicio: EmpaqueService;
  const TX = { soy: 'transaccion' };
  const FECHA = new Date('2026-11-09T15:00:00.000Z');
  const orden: string[] = [];
  const repositorio = {
    listarPorEmpacar: jest.fn(),
    buscarEmpaque: jest.fn(),
    marcarEmpacado: jest.fn(),
  };
  const pedidos = { enTransaccion: jest.fn(), bloquearPedido: jest.fn() };

  function bloqueado(estado: string) {
    pedidos.bloquearPedido.mockImplementation(function () {
      orden.push('bloquear');
      return Promise.resolve({ id: 80, estado, clienteId: 1, creadoPorId: 2 });
    });
  }

  function filaEmpacada(empacadorId = 7) {
    return {
      numero: 15,
      estado: 'empacado',
      fechaEmpaque: FECHA,
      empacador: { id: empacadorId, nombre: 'Empacador' },
    };
  }

  function sinCambios() {
    expect(repositorio.marcarEmpacado).not.toHaveBeenCalled();
  }

  beforeEach(async function () {
    orden.length = 0;
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    Object.values(pedidos).forEach(function (simulado) {
      simulado.mockReset();
    });
    pedidos.enTransaccion.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    const modulo = await Test.createTestingModule({
      providers: [
        EmpaqueService,
        { provide: EmpaqueRepository, useValue: repositorio },
        { provide: VentasRepository, useValue: pedidos },
      ],
    }).compile();
    servicio = modulo.get(EmpaqueService);
  });

  it('usa la página 1 y el tamaño por defecto', async function () {
    repositorio.listarPorEmpacar.mockResolvedValue([[], 0]);

    await expect(servicio.listarPorEmpacar({})).resolves.toEqual({
      pedidos: [],
      total: 0,
      pagina: 1,
      porPagina: POR_PAGINA_EMPAQUE,
      totalPaginas: 0,
    });
    expect(repositorio.listarPorEmpacar).toHaveBeenCalledWith({ saltar: 0, tomar: 20 });
  });

  it('calcula el salto y el total de páginas', async function () {
    repositorio.listarPorEmpacar.mockResolvedValue([[], 11]);

    const pagina = await servicio.listarPorEmpacar({ pagina: 3, porPagina: 5 });

    expect(repositorio.listarPorEmpacar).toHaveBeenCalledWith({ saltar: 10, tomar: 5 });
    expect(pagina).toMatchObject({ total: 11, pagina: 3, porPagina: 5, totalPaginas: 3 });
  });

  it('mapea cliente, fecha, nota, líneas y ubicación, y oculta el nombre de la variante única', async function () {
    repositorio.listarPorEmpacar.mockResolvedValue([[crearFila()], 1]);

    const { pedidos } = await servicio.listarPorEmpacar({});

    expect(pedidos).toEqual([
      {
        numero: 15,
        fecha: '2026-11-01T15:00:00.000Z',
        cliente: { id: 4, nombre: 'Tienda La Esquina' },
        nota: 'Empacar aparte',
        lineas: [
          {
            varianteId: 10,
            codigo: 'P-007',
            nombre: 'Toalla',
            variante: 'Azul',
            codigoVariante: 'T-AZ',
            cantidad: 2,
            ubicacion: UBICACION,
          },
          {
            varianteId: 11,
            codigo: 'P-001',
            nombre: 'Escoba',
            variante: null,
            codigoVariante: null,
            cantidad: 1,
            ubicacion: null,
          },
        ],
      },
    ]);
  });

  describe('empacarPedido', function () {
    it('bloquea antes de marcar y registra empacador y fecha en la transacción', async function () {
      bloqueado('facturado');
      repositorio.marcarEmpacado.mockImplementation(function () {
        orden.push('marcar');
        return Promise.resolve(filaEmpacada());
      });

      await expect(servicio.empacarPedido(15, 7)).resolves.toEqual({
        numero: 15,
        estado: 'empacado',
        fechaEmpaque: FECHA.toISOString(),
        empacador: { id: 7, nombre: 'Empacador' },
      });

      expect(orden).toEqual(['bloquear', 'marcar']);
      expect(pedidos.bloquearPedido).toHaveBeenCalledWith(TX, 15);
      expect(repositorio.marcarEmpacado).toHaveBeenCalledWith(TX, 80, 7, expect.any(Date));
    });

    it('un reintento devuelve el estado actual sin reemplazar quién ni cuándo', async function () {
      bloqueado('empacado');
      repositorio.buscarEmpaque.mockResolvedValue(filaEmpacada(7));

      const resultado = await servicio.empacarPedido(15, 99);

      expect(resultado.empacador).toEqual({ id: 7, nombre: 'Empacador' });
      expect(resultado.fechaEmpaque).toBe(FECHA.toISOString());
      expect(repositorio.buscarEmpaque).toHaveBeenCalledWith(TX, 80);
      sinCambios();
    });

    it.each(['pendiente', 'en_reparto', 'entregado', 'cancelado'])(
      'rechaza un pedido %s con 409',
      async function (estado) {
        bloqueado(estado);

        await expect(servicio.empacarPedido(15, 7)).rejects.toThrow(
          new ConflictException(MENSAJE_PEDIDO_NO_EMPACABLE),
        );
        sinCambios();
      },
    );

    it('responde 404 si el pedido no existe', async function () {
      pedidos.bloquearPedido.mockResolvedValue(null);

      await expect(servicio.empacarPedido(15, 7)).rejects.toThrow(
        new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE),
      );
      sinCambios();
    });
  });
});
