import { Prisma } from '../src/generated/prisma/client';
import { generarDemo } from './semilla-demo';
import {
  generarCobrosDemo,
  PRODUCTO_COBROS,
  sembrarCobrosDemo,
  type PagoCobroDemo,
  type PedidoCobroDemo,
} from './semilla-demo-cobros';
import { generarDevolucionesDemo } from './semilla-demo-devoluciones';
import { generarInventarioDemo } from './semilla-demo-inventario';

const plan = generarCobrosDemo();
const USUARIOS = { encargadaId: 2, empacadorId: 3, distribuidorId: 4, duenoId: 1 };
const AHORA = new Date('2026-11-18T12:00:00.000Z');

function centavos(valor: number): number {
  return Math.round(valor * 100);
}

function suma(valores: number[]): number {
  return (
    valores.reduce(function (total, valor) {
      return total + centavos(valor);
    }, 0) / 100
  );
}

function pagos(): { pedido: PedidoCobroDemo; pago: PagoCobroDemo }[] {
  return plan.pedidos.flatMap(function (pedido) {
    return pedido.pagos.map(function (pago) {
      return { pedido, pago };
    });
  });
}

function vigentes(): PedidoCobroDemo[] {
  return plan.pedidos.filter(function (pedido) {
    return pedido.estadoFactura !== 'anulada';
  });
}

function anuladas(): PedidoCobroDemo[] {
  return plan.pedidos.filter(function (pedido) {
    return pedido.estadoFactura === 'anulada';
  });
}

function pendientes(pedido: PedidoCobroDemo): PagoCobroDemo[] {
  return pedido.pagos.filter(function (pago) {
    return !pago.confirmado;
  });
}

describe('generarCobrosDemo', function () {
  it('es determinista y usa fechas fijas', function () {
    expect(generarCobrosDemo()).toEqual(plan);
  });

  describe('escenarios', function () {
    it('hay facturas cobrables del repartidor con saldo y disponible', function () {
      const cobrables = vigentes().filter(function (pedido) {
        const pendiente = suma(
          pendientes(pedido).map(function (pago) {
            return pago.monto;
          }),
        );
        return pedido.estado === 'entregado' && pedido.saldo > 0 && pendiente < pedido.saldo;
      });
      expect(cobrables.length).toBeGreaterThanOrEqual(3);
      expect(
        cobrables.some(function (pedido) {
          return pedido.pagos.length === 0;
        }),
      ).toBe(true);
      expect(
        vigentes().some(function (pedido) {
          const pendiente = suma(
            pendientes(pedido).map(function (pago) {
              return pago.monto;
            }),
          );
          return pedido.saldo > 0 && pendiente === pedido.saldo;
        }),
      ).toBe(true);
    });

    it('hay transferencias pendientes de facturas vigentes que se pueden confirmar', function () {
      const transferencias = pagos().filter(function ({ pedido, pago }) {
        return (
          pedido.estadoFactura !== 'anulada' && pago.medio === 'transferencia' && !pago.confirmado
        );
      });
      expect(transferencias.length).toBeGreaterThanOrEqual(2);
      for (const { pedido, pago } of transferencias) {
        expect(pago.monto).toBeLessThanOrEqual(pedido.saldo);
      }
    });

    it('hay efectivo pendiente de cuadre repartido entre varias facturas vigentes', function () {
      const efectivo = pagos().filter(function ({ pedido, pago }) {
        return (
          pedido.estadoFactura !== 'anulada' &&
          pago.medio === 'efectivo' &&
          !pago.confirmado &&
          pago.cuadre === null
        );
      });
      expect(
        new Set(
          efectivo.map(function ({ pedido }) {
            return pedido.clave;
          }),
        ).size,
      ).toBeGreaterThanOrEqual(3);
      expect(
        efectivo.some(function ({ pago }) {
          return !Number.isInteger(pago.monto);
        }),
      ).toBe(true);
    });

    it('el historial tiene cuadres con faltante y con sobrante y pagos ligados', function () {
      expect(
        plan.cuadres.some(function (cuadre) {
          return cuadre.diferencia < 0;
        }),
      ).toBe(true);
      expect(
        plan.cuadres.some(function (cuadre) {
          return cuadre.diferencia > 0;
        }),
      ).toBe(true);
      plan.cuadres.forEach(function (_cuadre, indice) {
        expect(
          pagos().filter(function ({ pago }) {
            return pago.cuadre === indice;
          }).length,
        ).toBeGreaterThan(0);
      });
      expect(
        pagos().filter(function ({ pago }) {
          return pago.cuadre === 0;
        }).length,
      ).toBeGreaterThanOrEqual(2);
    });

    it('hay una transferencia y efectivo pendientes de facturas anuladas, sin confirmar ni cuadre', function () {
      const enRevision = anuladas().flatMap(function (pedido) {
        return pedido.pagos;
      });
      expect(
        enRevision.map(function (pago) {
          return pago.medio;
        }),
      ).toEqual(expect.arrayContaining(['transferencia', 'efectivo']));
      for (const pago of enRevision) {
        expect(pago.confirmado).toBe(false);
        expect(pago.cuadre).toBeNull();
      }
    });
  });

  describe('invariantes', function () {
    it('el saldo de cada factura vigente es el total menos los pagos confirmados, y pagada solo en 0', function () {
      for (const pedido of vigentes()) {
        const confirmados = suma(
          pedido.pagos
            .filter(function (pago) {
              return pago.confirmado;
            })
            .map(function (pago) {
              return pago.monto;
            }),
        );
        expect(pedido.total).toBe(pedido.cantidad * PRODUCTO_COBROS.precio);
        expect(pedido.saldo).toBe(suma([pedido.total, -confirmados]));
        expect(pedido.saldo).toBeGreaterThanOrEqual(0);
        expect(pedido.estadoFactura).toBe(pedido.saldo === 0 ? 'pagada' : 'pendiente');
        expect(pedido.estado).toBe('entregado');
      }
    });

    it('los pagos pendientes de una factura vigente no superan su saldo', function () {
      for (const pedido of vigentes()) {
        const pendiente = suma(
          pendientes(pedido).map(function (pago) {
            return pago.monto;
          }),
        );
        expect(pendiente).toBeLessThanOrEqual(pedido.saldo);
      }
    });

    it('las facturas anuladas conservan el saldo total y sus pedidos están cancelados', function () {
      expect(anuladas()).toHaveLength(2);
      for (const pedido of anuladas()) {
        expect(pedido.saldo).toBe(pedido.total);
        expect(pedido.estado).toBe('cancelado');
        expect(pedido.cancelacion).not.toBeNull();
        expect(pedido.fechaEntrega).toBeNull();
      }
    });

    it('cada cuadre tiene el esperado igual a sus pagos y diferencia entregado menos esperado', function () {
      plan.cuadres.forEach(function (cuadre, indice) {
        const ligados = pagos().filter(function ({ pago }) {
          return pago.cuadre === indice;
        });
        expect(cuadre.montoEsperado).toBe(
          suma(
            ligados.map(function ({ pago }) {
              return pago.monto;
            }),
          ),
        );
        expect(cuadre.diferencia).toBe(suma([cuadre.montoEntregado, -cuadre.montoEsperado]));
        for (const { pedido, pago } of ligados) {
          expect(pago.medio).toBe('efectivo');
          expect(pago.confirmado).toBe(true);
          expect(pedido.estadoFactura).not.toBe('anulada');
          expect(pago.fecha.getTime()).toBeLessThan(cuadre.fecha.getTime());
        }
      });
    });

    it('solo el efectivo puede estar en un cuadre y todo pago confirmado en efectivo tiene cuadre', function () {
      for (const { pago } of pagos()) {
        if (pago.cuadre !== null) {
          expect(pago.medio).toBe('efectivo');
        }
        if (pago.medio === 'efectivo' && pago.confirmado) {
          expect(pago.cuadre).not.toBeNull();
        }
      }
    });

    it('las claves de pedidos y pagos son estables, únicas y no chocan con otras demostraciones', function () {
      const clavesPedidos = plan.pedidos.map(function (pedido) {
        return pedido.clave;
      });
      const clavesPagos = pagos().map(function ({ pago }) {
        return pago.clave;
      });
      expect(new Set(clavesPedidos).size).toBe(clavesPedidos.length);
      expect(new Set(clavesPagos).size).toBe(clavesPagos.length);
      for (const clave of clavesPedidos) {
        expect(clave).toMatch(/^semilla-cobros-\d{3}$/);
      }
      for (const clave of clavesPagos) {
        expect(clave).toMatch(/^semilla-cobros-pago-\d{3}-\d$/);
      }
      const otras = [
        ...generarDemo(AHORA).pedidos.map(function (pedido) {
          return pedido.clave;
        }),
        ...generarDevolucionesDemo().pedidos.map(function (pedido) {
          return pedido.clave;
        }),
      ];
      for (const clave of otras) {
        expect(clavesPedidos).not.toContain(clave);
      }
    });

    it('el código de producto no choca con los demás datos de demostración', function () {
      const otros = [
        ...generarDemo(AHORA).productos,
        ...generarInventarioDemo().productos,
        ...generarDevolucionesDemo().productos,
      ].map(function (producto) {
        return producto.codigo;
      });
      expect(otros).not.toContain(PRODUCTO_COBROS.codigo);
    });

    it('las fechas siguen el flujo y ninguna es futura', function () {
      for (const pedido of plan.pedidos) {
        expect(pedido.fechaFactura.getTime()).toBeGreaterThan(pedido.fecha.getTime());
        if (pedido.fechaEntrega && pedido.fechaEmpaque) {
          expect(pedido.fechaEmpaque.getTime()).toBeGreaterThan(pedido.fechaFactura.getTime());
          expect(pedido.fechaEntrega.getTime()).toBeGreaterThan(pedido.fechaEmpaque.getTime());
        }
        for (const pago of pedido.pagos) {
          expect(pago.fecha.getTime()).toBeGreaterThan(
            (pedido.fechaEntrega ?? pedido.fechaFactura).getTime(),
          );
          expect(pago.fecha.getTime()).toBeLessThan(AHORA.getTime());
        }
      }
      for (const cuadre of plan.cuadres) {
        expect(cuadre.fecha.getTime()).toBeLessThan(AHORA.getTime());
      }
    });

    it('el inventario descuenta lo entregado y nunca queda negativo', function () {
      const entregado = suma(
        plan.pedidos
          .filter(function (pedido) {
            return pedido.estado === 'entregado';
          })
          .map(function (pedido) {
            return pedido.cantidad;
          }),
      );
      expect(plan.movimientos[0]).toMatchObject({ tipo: 'entrada', pedido: null });
      expect(plan.stockFinal).toBe(plan.movimientos[0].cantidad - entregado);
      let stock = 0;
      for (const movimiento of plan.movimientos) {
        stock += movimiento.cantidad;
        expect(movimiento.stockResultante).toBe(stock);
        expect(stock).toBeGreaterThanOrEqual(0);
      }
      expect(
        plan.movimientos.filter(function (movimiento) {
          return movimiento.tipo === 'salida';
        }),
      ).toHaveLength(vigentes().length);
    });
  });
});

describe('sembrarCobrosDemo', function () {
  interface Opciones {
    producto?: { nombre: string } | null;
    pedidos?: number;
    pagos?: number;
    cuadres?: number;
  }

  function crearTx(opciones: Opciones = {}) {
    let siguiente = 100;
    function crearId() {
      siguiente += 1;
      return Promise.resolve({ id: siguiente, fecha: new Date() });
    }
    return {
      $executeRaw: jest.fn().mockResolvedValue(1),
      cliente: {
        findFirst: jest.fn().mockImplementation(function () {
          siguiente += 1;
          return Promise.resolve({ id: siguiente });
        }),
      },
      categoria: { findUnique: jest.fn().mockResolvedValue({ id: 1 }) },
      ubicacion: { findUnique: jest.fn().mockResolvedValue({ id: 1 }) },
      producto: {
        findUnique: jest.fn().mockResolvedValue(opciones.producto ?? null),
        create: jest.fn().mockImplementation(crearId),
      },
      precio: { create: jest.fn().mockImplementation(crearId) },
      variante: { create: jest.fn().mockImplementation(crearId) },
      cuadreEfectivo: {
        count: jest.fn().mockResolvedValue(opciones.cuadres ?? 0),
        create: jest.fn().mockImplementation(crearId),
      },
      pedido: {
        count: jest.fn().mockResolvedValue(opciones.pedidos ?? 0),
        aggregate: jest.fn().mockResolvedValue({ _max: { numero: 299 } }),
        create: jest.fn().mockImplementation(crearId),
      },
      factura: {
        aggregate: jest.fn().mockResolvedValue({ _max: { numero: 141 } }),
        create: jest.fn().mockImplementation(crearId),
      },
      pago: {
        count: jest.fn().mockResolvedValue(opciones.pagos ?? 0),
        create: jest.fn().mockImplementation(crearId),
      },
      movimientoInventario: { create: jest.fn().mockImplementation(crearId) },
    };
  }

  type TxSimulada = ReturnType<typeof crearTx>;

  function ejecutar(tx: TxSimulada) {
    return sembrarCobrosDemo(tx as unknown as Prisma.TransactionClient, USUARIOS);
  }

  function escrituras(tx: TxSimulada) {
    return [
      tx.producto.create,
      tx.precio.create,
      tx.variante.create,
      tx.cuadreEfectivo.create,
      tx.pedido.create,
      tx.factura.create,
      tx.pago.create,
      tx.movimientoInventario.create,
      tx.$executeRaw,
    ].reduce(function (total, simulado) {
      return total + simulado.mock.calls.length;
    }, 0);
  }

  function datos<T>(simulado: jest.Mock): T[] {
    return simulado.mock.calls.map(function (llamada) {
      return (llamada as [{ data: T }])[0].data;
    });
  }

  const COMPLETO: Opciones = {
    producto: { nombre: PRODUCTO_COBROS.nombre },
    pedidos: plan.pedidos.length,
    pagos: pagos().length,
    cuadres: plan.cuadres.length,
  };

  it('crea el producto, los cuadres, los pedidos con factura, los pagos y los movimientos', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    expect(tx.producto.create).toHaveBeenCalledTimes(1);
    expect(tx.variante.create).toHaveBeenCalledTimes(1);
    expect(tx.cuadreEfectivo.create).toHaveBeenCalledTimes(plan.cuadres.length);
    expect(tx.pedido.create).toHaveBeenCalledTimes(plan.pedidos.length);
    expect(tx.factura.create).toHaveBeenCalledTimes(plan.pedidos.length);
    expect(tx.pago.create).toHaveBeenCalledTimes(pagos().length);
    expect(tx.movimientoInventario.create).toHaveBeenCalledTimes(plan.movimientos.length);
    expect(
      datos<{ stockActual: number; stockReservado: number }>(tx.variante.create)[0],
    ).toMatchObject({ stockActual: plan.stockFinal, stockReservado: 0 });
  });

  it('numera pedidos y facturas consecutivamente desde los mayores de la empresa y guarda saldos y estados del plan', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    const facturas = datos<{ numero: number; total: number; saldo: number; estado: string }>(
      tx.factura.create,
    );
    facturas.forEach(function (factura, indice) {
      expect(factura).toMatchObject({
        numero: 142 + indice,
        total: plan.pedidos[indice].total,
        saldo: plan.pedidos[indice].saldo,
        estado: plan.pedidos[indice].estadoFactura,
      });
    });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    const numerosPedido = tx.pedido.create.mock.calls.map(function (llamada) {
      return (llamada as [{ data: { numero: number } }])[0].data.numero;
    });
    expect(numerosPedido).toEqual(
      numerosPedido.map(function (_numero, indice) {
        return 300 + indice;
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
  });

  it('los pedidos vigentes quedan entregados por el repartidor y los anulados cancelados sin repartidor', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    const pedidos = datos<{
      estado: string;
      distribuidorId: number | null;
      claveIdempotencia: string;
    }>(tx.pedido.create);
    pedidos.forEach(function (pedido, indice) {
      expect(pedido.claveIdempotencia).toBe(plan.pedidos[indice].clave);
      expect(pedido.estado).toBe(plan.pedidos[indice].estado);
      expect(pedido.distribuidorId).toBe(
        plan.pedidos[indice].estado === 'entregado' ? USUARIOS.distribuidorId : null,
      );
    });
  });

  it('los pagos llevan su clave estable, quién los recibió y su cuadre; los anulados quedan pendientes y sin cuadre', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    const cuadres = tx.cuadreEfectivo.create.mock.results.map(function (resultado) {
      return (resultado.value as Promise<{ id: number }>).then(function (cuadre) {
        return cuadre.id;
      });
    });
    const idsCuadres = await Promise.all(cuadres);
    const creados = datos<{
      claveIdempotencia: string;
      monto: number;
      confirmado: boolean;
      confirmadoPorId: number | null;
      cuadreId: number | null;
      recibidoPorId: number;
    }>(tx.pago.create);
    pagos().forEach(function ({ pedido, pago }, indice) {
      const creado = creados[indice];
      expect(creado.claveIdempotencia).toBe(pago.clave);
      expect(creado.monto).toBe(pago.monto);
      expect(creado.recibidoPorId).toBe(USUARIOS.distribuidorId);
      expect(creado.confirmado).toBe(pago.confirmado);
      expect(creado.confirmadoPorId === null).toBe(!pago.confirmado);
      expect(creado.cuadreId).toBe(pago.cuadre === null ? null : idsCuadres[pago.cuadre]);
      if (pedido.estadoFactura === 'anulada') {
        expect(creado.confirmado).toBe(false);
        expect(creado.cuadreId).toBeNull();
      }
    });
  });

  it('los cuadres guardan esperado, entregado y diferencia del plan', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    expect(
      datos<{
        distribuidorId: number;
        recibidoPorId: number;
        montoEsperado: number;
        montoEntregado: number;
        diferencia: number;
      }>(tx.cuadreEfectivo.create),
    ).toEqual(
      plan.cuadres.map(function (cuadre) {
        return expect.objectContaining({
          distribuidorId: USUARIOS.distribuidorId,
          recibidoPorId: USUARIOS.encargadaId,
          montoEsperado: cuadre.montoEsperado,
          montoEntregado: cuadre.montoEntregado,
          diferencia: cuadre.diferencia,
        }) as unknown;
      }),
    );
  });

  it('una segunda ejecución no escribe nada', async function () {
    const tx = crearTx(COMPLETO);

    await ejecutar(tx);

    expect(escrituras(tx)).toBe(0);
    expect(tx.cliente.findFirst).not.toHaveBeenCalled();
  });

  it.each([
    ['solo existe el producto', { producto: { nombre: PRODUCTO_COBROS.nombre } }],
    ['faltan pedidos', { ...COMPLETO, pedidos: 3 }],
    ['faltan pagos', { ...COMPLETO, pagos: 2 }],
    ['faltan cuadres', { ...COMPLETO, cuadres: 1 }],
    ['hay pagos con claves de la demo sin pedidos', { pagos: 1 }],
    ['hay pedidos sin producto', { pedidos: plan.pedidos.length }],
    ['hay cuadres ligados a pagos de la demo', { cuadres: 1 }],
  ] as [string, Opciones][])('si %s se detiene sin escribir', async function (_caso, opciones) {
    const tx = crearTx(opciones);

    await expect(ejecutar(tx)).rejects.toThrow('incompletos o chocan con otros registros');
    expect(escrituras(tx)).toBe(0);
  });

  it('se detiene sin escribir si el código pertenece a otro producto', async function () {
    const tx = crearTx({ producto: { nombre: 'Producto ajeno' } });

    await expect(ejecutar(tx)).rejects.toThrow('ya pertenece a otro producto');
    expect(escrituras(tx)).toBe(0);
  });

  it('se detiene sin escribir si falta un cliente de demostración', async function () {
    const tx = crearTx();
    tx.cliente.findFirst.mockResolvedValueOnce({ id: 1 }).mockResolvedValueOnce(null);

    await expect(ejecutar(tx)).rejects.toThrow('Falta el cliente de demostración');
    expect(escrituras(tx)).toBe(0);
  });

  it.each([
    ['la categoría', 'categoria', 'Falta la categoría Hogar'],
    ['la ubicación', 'ubicacion', 'Falta la ubicación Cuarto 2 / Caja 1'],
  ] as const)('se detiene sin escribir si falta %s', async function (_caso, modelo, mensaje) {
    const tx = crearTx();
    tx[modelo].findUnique.mockResolvedValue(null);

    await expect(ejecutar(tx)).rejects.toThrow(mensaje);
    expect(escrituras(tx)).toBe(0);
  });
});
