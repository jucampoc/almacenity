import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { VentasRepository } from '../ventas.repository';
import { MENSAJE_PEDIDO_INEXISTENTE } from '../ventas.service';
import { EmpaqueRepository } from './empaque.repository';
import {
  EmpaqueService,
  LineasSinEmpacarException,
  MENSAJE_FUERA_DE_COLA,
  MENSAJE_LINEA_AJENA,
  MENSAJE_LINEA_NO_EDITABLE,
  MENSAJE_LINEAS_SIN_EMPACAR,
  MENSAJE_PEDIDO_NO_EMPACABLE,
  POR_PAGINA_EMPAQUE,
} from './empaque.service';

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
        empacada: true,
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
        empacada: false,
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
    listarLineasPendientes: jest.fn(),
    marcarLinea: jest.fn(),
    buscarPorEmpacar: jest.fn(),
    buscarPorNumero: jest.fn(),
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
    repositorio.listarLineasPendientes.mockImplementation(function () {
      orden.push('pendientes');
      return Promise.resolve([]);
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

  describe('obtenerPorEmpacar', function () {
    it('devuelve el pedido facturado con el mismo formato de la cola', async function () {
      repositorio.buscarPorNumero.mockResolvedValue({ ...crearFila(), estado: 'facturado' });

      const pedido = await servicio.obtenerPorEmpacar(15);

      expect(repositorio.buscarPorNumero).toHaveBeenCalledWith(15);
      expect(pedido).toEqual({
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
            empacada: true,
          },
          {
            varianteId: 11,
            codigo: 'P-001',
            nombre: 'Escoba',
            variante: null,
            codigoVariante: null,
            cantidad: 1,
            ubicacion: null,
            empacada: false,
          },
        ],
      });
      expect(pedido).not.toHaveProperty('estado');
    });

    it('responde 404 si el pedido no existe', async function () {
      repositorio.buscarPorNumero.mockResolvedValue(null);

      await expect(servicio.obtenerPorEmpacar(99)).rejects.toEqual(
        new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE),
      );
    });

    it.each(['pendiente', 'empacado', 'en_reparto', 'entregado', 'cancelado'])(
      'responde 404 si el pedido está %s',
      async function (estado) {
        repositorio.buscarPorNumero.mockResolvedValue({ ...crearFila(), estado });

        await expect(servicio.obtenerPorEmpacar(15)).rejects.toEqual(
          new NotFoundException(MENSAJE_FUERA_DE_COLA),
        );
      },
    );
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
            empacada: true,
          },
          {
            varianteId: 11,
            codigo: 'P-001',
            nombre: 'Escoba',
            variante: null,
            codigoVariante: null,
            cantidad: 1,
            ubicacion: null,
            empacada: false,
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

      expect(orden).toEqual(['bloquear', 'pendientes', 'marcar']);
      expect(repositorio.listarLineasPendientes).toHaveBeenCalledWith(TX, 80);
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

  describe('empacarPedido con líneas pendientes', function () {
    it('rechaza con 409 y lista los productos sin empacar, sin marcar el pedido', async function () {
      bloqueado('facturado');
      repositorio.listarLineasPendientes.mockResolvedValue([
        {
          varianteId: 10,
          variante: { nombre: 'Azul', producto: { nombre: 'Toalla', manejaVariantes: true } },
        },
        {
          varianteId: 11,
          variante: { nombre: 'Única', producto: { nombre: 'Escoba', manejaVariantes: false } },
        },
      ]);

      const error = await servicio.empacarPedido(15, 7).catch(function (motivo: unknown) {
        return motivo;
      });

      expect(error).toBeInstanceOf(LineasSinEmpacarException);
      expect((error as LineasSinEmpacarException).getResponse()).toEqual({
        statusCode: 409,
        message: MENSAJE_LINEAS_SIN_EMPACAR,
        error: 'Conflict',
        lineas: [
          { varianteId: 10, nombre: 'Toalla (Azul)' },
          { varianteId: 11, nombre: 'Escoba' },
        ],
      });
      sinCambios();
    });
  });

  describe('marcarLinea', function () {
    beforeEach(function () {
      repositorio.marcarLinea.mockImplementation(function () {
        orden.push('linea');
        return Promise.resolve(true);
      });
      repositorio.buscarPorEmpacar.mockResolvedValue(crearFila());
    });

    it('bloquea el pedido, marca la línea con quién y cuándo, y devuelve el avance', async function () {
      bloqueado('facturado');

      const pedido = await servicio.marcarLinea(15, 11, { empacada: true }, 7);

      expect(orden).toEqual(['bloquear', 'linea']);
      expect(pedidos.bloquearPedido).toHaveBeenCalledWith(TX, 15);
      expect(repositorio.marcarLinea).toHaveBeenCalledWith(TX, 80, 11, {
        empacada: true,
        empacadaPorId: 7,
        fechaEmpacada: expect.any(Date) as Date,
      });
      expect(repositorio.buscarPorEmpacar).toHaveBeenCalledWith(TX, 80);
      expect(
        pedido.lineas.map(function (linea) {
          return [linea.varianteId, linea.empacada];
        }),
      ).toEqual([
        [10, true],
        [11, false],
      ]);
    });

    it('desmarcar borra quién y cuándo', async function () {
      bloqueado('facturado');

      await servicio.marcarLinea(15, 10, { empacada: false }, 7);

      expect(repositorio.marcarLinea).toHaveBeenCalledWith(TX, 80, 10, {
        empacada: false,
        empacadaPorId: null,
        fechaEmpacada: null,
      });
    });

    it('responde 404 si el producto no pertenece al pedido', async function () {
      bloqueado('facturado');
      repositorio.marcarLinea.mockResolvedValue(false);

      await expect(servicio.marcarLinea(15, 999, { empacada: true }, 7)).rejects.toThrow(
        new NotFoundException(MENSAJE_LINEA_AJENA),
      );
      expect(repositorio.buscarPorEmpacar).not.toHaveBeenCalled();
    });

    it.each(['pendiente', 'empacado', 'en_reparto', 'entregado', 'cancelado'])(
      'en un pedido %s responde 409 sin tocar las líneas',
      async function (estado) {
        bloqueado(estado);

        await expect(servicio.marcarLinea(15, 10, { empacada: true }, 7)).rejects.toThrow(
          new ConflictException(MENSAJE_LINEA_NO_EDITABLE),
        );
        expect(repositorio.marcarLinea).not.toHaveBeenCalled();
      },
    );

    it('responde 404 si el pedido no existe', async function () {
      pedidos.bloquearPedido.mockResolvedValue(null);

      await expect(servicio.marcarLinea(15, 10, { empacada: true }, 7)).rejects.toThrow(
        new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE),
      );
      expect(repositorio.marcarLinea).not.toHaveBeenCalled();
    });
  });
});
