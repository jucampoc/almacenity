import { generarDemo, sembrarDemo, type PedidoDemo } from './semilla-demo';
import type { Prisma } from '../src/generated/prisma/client';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';

const AHORA = new Date('2026-11-09T15:00:00.000Z');
const USUARIOS = { encargadaId: 1, empacadorId: 2, distribuidorId: 3, duenoId: 4 };

const plan = generarDemo(AHORA);

function conEstado(estado: PedidoDemo['estado']) {
  return plan.pedidos.filter(function (pedido) {
    return pedido.estado === estado;
  });
}

function facturas() {
  return plan.pedidos.flatMap(function (pedido) {
    return pedido.factura ? [pedido.factura] : [];
  });
}

function vigentes() {
  return facturas().filter(function (factura) {
    return factura.estado !== 'anulada';
  });
}

describe('generarDemo', function () {
  it('alcanza tres páginas de 20 en empaque y en facturas', function () {
    expect(conEstado('facturado').length).toBeGreaterThanOrEqual(41);
    expect(vigentes().length).toBeGreaterThanOrEqual(41);
    for (const pedido of conEstado('facturado')) {
      expect(pedido.factura?.estado).not.toBe('anulada');
    }
  });

  it('tiene al menos 12 clientes activos, uno inactivo, y más de 10 con la palabra Demo', function () {
    const activos = plan.clientes.filter(function (cliente) {
      return cliente.activo;
    });

    expect(activos.length).toBeGreaterThanOrEqual(12);
    expect(plan.clientes.length - activos.length).toBe(1);
    expect(
      plan.clientes.filter(function (cliente) {
        return cliente.nombre.includes('Demo');
      }).length,
    ).toBeGreaterThan(10);
    expect(
      new Set(
        plan.clientes.map(function (cliente) {
          return cliente.telefono;
        }),
      ).size,
    ).toBe(plan.clientes.length);
  });

  it('reparte los pedidos entre todos los clientes', function () {
    expect(
      new Set(
        plan.pedidos.map(function (pedido) {
          return pedido.cliente;
        }),
      ).size,
    ).toBe(plan.clientes.length);
  });

  it('las claves son únicas y una variante no se repite en un pedido', function () {
    expect(
      new Set(
        plan.pedidos.map(function (pedido) {
          return pedido.clave;
        }),
      ).size,
    ).toBe(plan.pedidos.length);
    for (const pedido of plan.pedidos) {
      const variantes = pedido.lineas.map(function (linea) {
        return `${linea.codigo}|${linea.variante}`;
      });
      expect(new Set(variantes).size).toBe(variantes.length);
    }
  });

  it('el total del pedido y de su factura es la suma de sus líneas', function () {
    for (const pedido of plan.pedidos) {
      const suma = pedido.lineas.reduce(function (acumulado, linea) {
        return acumulado + linea.cantidad * linea.precioUnitario;
      }, 0);
      expect(pedido.total).toBe(suma);
      if (pedido.factura) {
        expect(pedido.factura.total).toBe(suma);
      }
    }
  });

  it('el saldo es el total menos los pagos confirmados y respeta los límites', function () {
    for (const factura of facturas()) {
      const confirmado = factura.pagos
        .filter(function (pago) {
          return pago.confirmado;
        })
        .reduce(function (suma, pago) {
          return suma + pago.monto;
        }, 0);
      expect(factura.saldo).toBe(factura.total - confirmado);
      expect(factura.saldo).toBeGreaterThanOrEqual(0);
      expect(factura.saldo).toBeLessThanOrEqual(factura.total);
      for (const pago of factura.pagos) {
        expect(pago.monto).toBeGreaterThan(0);
      }
    }
  });

  it('una factura pagada queda en cero solo con transferencias confirmadas', function () {
    const pagadas = facturas().filter(function (factura) {
      return factura.estado === 'pagada';
    });

    expect(pagadas.length).toBeGreaterThanOrEqual(21);
    for (const factura of pagadas) {
      expect(factura.saldo).toBe(0);
      for (const pago of factura.pagos) {
        expect(pago).toMatchObject({ medio: 'transferencia', confirmado: true });
      }
    }
  });

  it('el efectivo sin cuadre queda sin confirmar', function () {
    const efectivo = facturas().flatMap(function (factura) {
      return factura.pagos.filter(function (pago) {
        return pago.medio === 'efectivo';
      });
    });

    expect(efectivo.length).toBeGreaterThan(0);
    for (const pago of efectivo) {
      expect(pago.confirmado).toBe(false);
    }
  });

  it('solo las financiadas tienen vencimiento y tienen ambas formas de pago', function () {
    const formas = new Set(
      vigentes().map(function (factura) {
        return factura.formaPago;
      }),
    );

    expect(formas).toEqual(new Set(['contado', 'financiado']));
    for (const factura of facturas()) {
      expect(factura.fechaVencimiento !== null).toBe(factura.formaPago === 'financiado');
    }
  });

  it('una factura anulada pertenece a un pedido cancelado, sin pagos y con motivo', function () {
    const cancelados = conEstado('cancelado');

    expect(cancelados.length).toBeGreaterThan(0);
    for (const pedido of cancelados) {
      expect(pedido.factura).toMatchObject({ estado: 'anulada', pagos: [] });
      expect(pedido.cancelacion?.motivo).toBeTruthy();
      expect(pedido.fechaEmpaque).toBeNull();
    }
  });

  it('los empacados registran fecha y los pendientes no tienen factura', function () {
    for (const pedido of conEstado('empacado')) {
      expect(pedido.fechaEmpaque).not.toBeNull();
      expect(pedido.factura?.estado).not.toBe('anulada');
    }
    expect(conEstado('pendiente').length).toBeGreaterThan(0);
    for (const pedido of conEstado('pendiente')) {
      expect(pedido.factura).toBeNull();
    }
  });

  it('las fechas son pasadas, crecientes y cubren varios meses', function () {
    let anterior = 0;
    for (const pedido of plan.pedidos) {
      expect(pedido.fecha.getTime()).toBeLessThan(AHORA.getTime());
      expect(pedido.fecha.getTime()).toBeGreaterThan(anterior);
      anterior = pedido.fecha.getTime();
      for (const fecha of [
        pedido.factura?.fecha,
        pedido.fechaEmpaque,
        pedido.cancelacion?.fecha,
        ...(pedido.factura?.pagos.map(function (pago) {
          return pago.fecha;
        }) ?? []),
      ]) {
        if (fecha) {
          expect(fecha.getTime()).toBeLessThan(AHORA.getTime());
          expect(fecha.getTime()).toBeGreaterThanOrEqual(pedido.fecha.getTime());
        }
      }
    }
    const meses = new Set(
      plan.pedidos.map(function (pedido) {
        return pedido.fecha.toISOString().slice(0, 7);
      }),
    );
    expect(meses.size).toBeGreaterThanOrEqual(3);
  });

  it('el precio inicial es anterior a todos los pedidos', function () {
    expect(plan.fechaPrecioInicial.getTime()).toBeLessThan(plan.pedidos[0].fecha.getTime());
  });

  it('un producto sin ubicación y uno con variantes están en los pedidos', function () {
    const codigos = new Set(
      plan.pedidos.flatMap(function (p) {
        return p.lineas.map(function (linea) {
          return linea.codigo;
        });
      }),
    );

    expect(codigos).toEqual(new Set(['DEMO-01', 'DEMO-02', 'DEMO-03', 'DEMO-04']));
    expect(
      plan.productos.find(function (producto) {
        return producto.codigo === 'DEMO-03';
      })?.ubicacion,
    ).toBeNull();
  });
});

describe('sembrarDemo', function () {
  function crearTx(pedidosExistentes: boolean, numeroMaximo: number | null) {
    let siguiente = 100;
    function crearId() {
      siguiente += 1;
      return { id: siguiente };
    }
    return {
      $executeRaw: jest.fn().mockResolvedValue(1),
      cliente: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(crearId),
      },
      categoria: { findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 1 }) },
      ubicacion: { findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 1 }) },
      producto: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(crearId),
      },
      precio: { create: jest.fn().mockResolvedValue({}) },
      movimientoInventario: { create: jest.fn().mockResolvedValue({}) },
      variante: {
        create: jest.fn().mockImplementation(crearId),
        update: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
      },
      pedido: {
        findUnique: jest.fn().mockResolvedValue(pedidosExistentes ? { id: 1 } : null),
        aggregate: jest.fn().mockResolvedValue({ _max: { numero: 19 } }),
        create: jest.fn().mockImplementation(crearId),
      },
      factura: {
        aggregate: jest.fn().mockResolvedValue({ _max: { numero: numeroMaximo } }),
        create: jest.fn().mockImplementation(crearId),
      },
      pago: { create: jest.fn().mockResolvedValue({}) },
    };
  }

  function ejecutar(tx: ReturnType<typeof crearTx>) {
    return sembrarDemo(tx as unknown as Prisma.TransactionClient, USUARIOS, AHORA);
  }

  function variantesPorCodigo(tx: ReturnType<typeof crearTx>) {
    const porCodigo = new Map(
      plan.productos.map(function (producto, indice) {
        return [producto.codigo, indice] as const;
      }),
    );
    tx.producto.findUnique.mockImplementation(function (consulta: {
      where: { empresaId_codigo: { empresaId: number; codigo: string } };
    }) {
      expect(consulta.where.empresaId_codigo.empresaId).toBe(EMPRESA_INICIAL_ID);
      const indice = porCodigo.get(consulta.where.empresaId_codigo.codigo) as number;
      return Promise.resolve({ id: indice, nombre: plan.productos[indice].nombre });
    });
    tx.variante.findMany.mockImplementation(function (consulta: { where: { productoId: number } }) {
      return Promise.resolve(
        plan.productos[consulta.where.productoId].variantes.map(function (variante, indice) {
          return { id: 500 + consulta.where.productoId * 10 + indice, nombre: variante.nombre };
        }),
      );
    });
  }

  it('crea pedidos y facturas con números consecutivos desde el mayor existente de la empresa', async function () {
    const tx = crearTx(false, 7);
    variantesPorCodigo(tx);

    await ejecutar(tx);

    expect(tx.pedido.create).toHaveBeenCalledTimes(plan.pedidos.length);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    const numerosPedido = tx.pedido.create.mock.calls.map(function (llamada) {
      return (llamada as [{ data: { numero: number } }])[0].data.numero;
    });
    expect(numerosPedido).toEqual(
      numerosPedido.map(function (_numero, indice) {
        return 20 + indice;
      }),
    );
    expect(tx.pedido.aggregate).toHaveBeenCalledWith({
      where: { empresaId: 1 },
      _max: { numero: true },
    });
    expect(tx.factura.aggregate).toHaveBeenCalledWith({
      where: { empresaId: 1 },
      _max: { numero: true },
    });
    const numeros = tx.factura.create.mock.calls.map(function (llamada) {
      return (llamada as [{ data: { numero: number } }])[0].data.numero;
    });
    expect(numeros).toEqual(
      facturas().map(function (_factura, indice) {
        return 8 + indice;
      }),
    );
  });

  it('reserva el stock solo de los pedidos no cancelados', async function () {
    const tx = crearTx(false, null);
    variantesPorCodigo(tx);

    await ejecutar(tx);

    const esperado = plan.pedidos
      .filter(function (pedido) {
        return pedido.estado !== 'cancelado';
      })
      .reduce(function (suma, pedido) {
        return suma + pedido.lineas.length;
      }, 0);
    expect(tx.variante.update).toHaveBeenCalledTimes(esperado);
  });

  it('una segunda ejecución no crea pedidos, facturas, pagos ni reservas', async function () {
    const tx = crearTx(true, 80);
    variantesPorCodigo(tx);
    tx.cliente.findFirst.mockResolvedValue({ id: 9 });

    await ejecutar(tx);

    expect(tx.cliente.create).not.toHaveBeenCalled();
    expect(tx.producto.create).not.toHaveBeenCalled();
    expect(tx.pedido.create).not.toHaveBeenCalled();
    expect(tx.factura.create).not.toHaveBeenCalled();
    expect(tx.pago.create).not.toHaveBeenCalled();
    expect(tx.variante.update).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('se detiene si un código de demostración pertenece a otro producto', async function () {
    const tx = crearTx(false, null);
    tx.producto.findUnique.mockResolvedValue({ id: 3, nombre: 'Producto ajeno' });

    await expect(ejecutar(tx)).rejects.toThrow('ya pertenece a otro producto');
    expect(tx.pedido.create).not.toHaveBeenCalled();
  });
});
