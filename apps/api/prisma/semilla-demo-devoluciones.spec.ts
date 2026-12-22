import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '../src/generated/prisma/client';
import { generarDemo } from './semilla-demo';
import {
  generarDevolucionesDemo,
  RUTA_FOTOS_DEMO,
  sembrarDevolucionesDemo,
  type DevolucionDemo,
  type PedidoDevolucionDemo,
} from './semilla-demo-devoluciones';
import { generarInventarioDemo } from './semilla-demo-inventario';

const plan = generarDevolucionesDemo();
const USUARIOS = { encargadaId: 2, empacadorId: 3, distribuidorId: 4, duenoId: 1 };
const AHORA = new Date('2026-11-14T12:00:00.000Z');

function devoluciones(): { pedido: PedidoDevolucionDemo; devolucion: DevolucionDemo }[] {
  return plan.pedidos.flatMap(function (pedido) {
    return pedido.devoluciones.map(function (devolucion) {
      return { pedido, devolucion };
    });
  });
}

function suma(valores: number[]): number {
  return valores.reduce(function (total, valor) {
    return total + valor;
  }, 0);
}

describe('generarDevolucionesDemo', function () {
  it('es determinista', function () {
    expect(generarDevolucionesDemo()).toEqual(plan);
  });

  it('ubica entregas y devoluciones recientes dentro de cada empresa', function () {
    const empresaId = 42;
    const reciente = generarDevolucionesDemo(new Date('2026-12-22T17:00:00.000Z'), empresaId);
    const desde = new Date('2026-12-01T05:00:00.000Z').getTime();
    const hasta = new Date('2026-12-23T05:00:00.000Z').getTime();

    expect(
      reciente.pedidos.some(function (pedido) {
        return pedido.fechaEntrega.getTime() >= desde && pedido.fechaEntrega.getTime() < hasta;
      }),
    ).toBe(true);
    expect(
      reciente.pedidos.every(function (pedido) {
        return pedido.clave.startsWith(`semilla-devoluciones-${empresaId}-`);
      }),
    ).toBe(true);
    expect(
      reciente.pedidos.some(function (pedido) {
        return pedido.devoluciones.some(function (devolucion) {
          return (
            devolucion.estado === 'aprobada' &&
            devolucion.fechaResolucion !== null &&
            devolucion.fechaResolucion.getTime() >= desde &&
            devolucion.fechaResolucion.getTime() < hasta
          );
        });
      }),
    ).toBe(true);
  });

  it('alcanza al menos tres páginas de 20 con los tres estados', function () {
    const todas = devoluciones();
    expect(todas.length).toBeGreaterThanOrEqual(41);
    for (const estado of ['pendiente', 'aprobada', 'rechazada']) {
      expect(
        todas.filter(function ({ devolucion }) {
          return devolucion.estado === estado;
        }).length,
      ).toBeGreaterThanOrEqual(10);
    }
  });

  it('cada estado tiene casos con cero, una y varias fotos', function () {
    for (const estado of ['pendiente', 'aprobada', 'rechazada']) {
      const fotos = new Set(
        devoluciones()
          .filter(function ({ devolucion }) {
            return devolucion.estado === estado;
          })
          .map(function ({ devolucion }) {
            return Math.min(devolucion.fotos.length, 2);
          }),
      );
      expect([...fotos].sort()).toEqual([0, 1, 2]);
    }
  });

  it('las fotos son imágenes de demostración locales que existen en la web y no se repiten en una devolución', function () {
    const publico = join(__dirname, '..', '..', 'web', 'public');
    const urls = new Set<string>();
    for (const { devolucion } of devoluciones()) {
      expect(new Set(devolucion.fotos).size).toBe(devolucion.fotos.length);
      for (const url of devolucion.fotos) {
        urls.add(url);
      }
    }
    expect(urls.size).toBeGreaterThan(1);
    for (const url of urls) {
      expect(url).toMatch(/^\/demo\/devoluciones\/foto-demo-\d+\.svg$/);
      expect(url.startsWith(RUTA_FOTOS_DEMO)).toBe(true);
      expect(existsSync(join(publico, url))).toBe(true);
    }
  });

  it('cada devolución pertenece a una línea del pedido y no supera lo vendido en ella', function () {
    for (const pedido of plan.pedidos) {
      pedido.lineas.forEach(function (linea, posicion) {
        const devuelto = suma(
          pedido.devoluciones
            .filter(function (devolucion) {
              return devolucion.linea === posicion;
            })
            .map(function (devolucion) {
              return devolucion.cantidad;
            }),
        );
        expect(devuelto).toBeLessThanOrEqual(linea.cantidad);
      });
      for (const devolucion of pedido.devoluciones) {
        expect(pedido.lineas[devolucion.linea]).toBeDefined();
        expect(devolucion.cantidad).toBeGreaterThan(0);
        expect(devolucion.motivo.length).toBeGreaterThan(0);
      }
    }
  });

  it('el crédito es cantidad por precio de venta solo en las aprobadas', function () {
    for (const { pedido, devolucion } of devoluciones()) {
      const linea = pedido.lineas[devolucion.linea];
      expect(devolucion.montoCredito).toBe(
        devolucion.estado === 'aprobada' ? devolucion.cantidad * linea.precioUnitario : 0,
      );
    }
  });

  it('el saldo de cada factura es total menos pagos confirmados y créditos aprobados', function () {
    for (const pedido of plan.pedidos) {
      const total = suma(
        pedido.lineas.map(function (linea) {
          return linea.cantidad * linea.precioUnitario;
        }),
      );
      const pagos = suma(
        pedido.pagos.map(function (pago) {
          return pago.monto;
        }),
      );
      const creditos = suma(
        pedido.devoluciones.map(function (devolucion) {
          return devolucion.montoCredito;
        }),
      );
      expect(pedido.total).toBe(total);
      expect(pedido.saldo).toBe(total - pagos - creditos);
      expect(pedido.saldo).toBeGreaterThan(0);
      expect(pedido.saldo).toBeLessThanOrEqual(total);
    }
    expect(
      plan.pedidos.some(function (pedido) {
        return pedido.pagos.length > 0;
      }),
    ).toBe(true);
  });

  it('las fechas siguen el flujo y ninguna es futura', function () {
    for (const pedido of plan.pedidos) {
      expect(pedido.fecha.getTime()).toBeGreaterThan(plan.fechaPrecio.getTime());
      expect(pedido.fechaFactura.getTime()).toBeGreaterThan(pedido.fecha.getTime());
      expect(pedido.fechaEmpaque.getTime()).toBeGreaterThan(pedido.fechaFactura.getTime());
      expect(pedido.fechaEntrega.getTime()).toBeGreaterThan(pedido.fechaEmpaque.getTime());
      for (const devolucion of pedido.devoluciones) {
        expect(devolucion.fecha.getTime()).toBeGreaterThan(pedido.fechaEntrega.getTime());
        if (devolucion.estado === 'pendiente') {
          expect(devolucion.fechaResolucion).toBeNull();
        } else {
          expect(devolucion.fechaResolucion!.getTime()).toBeGreaterThan(devolucion.fecha.getTime());
          expect(devolucion.fechaResolucion!.getTime()).toBeLessThan(AHORA.getTime());
        }
      }
    }
  });

  it('las devoluciones se reparten entre varios clientes, incluido uno inactivo', function () {
    const clientes = generarDemo(AHORA).clientes;
    const usados = new Set(
      plan.pedidos.map(function (pedido) {
        return pedido.cliente;
      }),
    );
    expect(usados.size).toBeGreaterThan(5);
    expect(
      [...usados].some(function (indice) {
        return !clientes[indice].activo;
      }),
    ).toBe(true);
    expect(plan.clientes).toEqual(
      clientes.map(function (cliente) {
        return { nombre: cliente.nombre, telefono: cliente.telefono };
      }),
    );
  });

  describe('inventario', function () {
    function movimientosDe(variante: string) {
      return plan.movimientos.filter(function (movimiento) {
        return movimiento.variante === variante;
      });
    }

    it('cada línea entregada tiene su salida y cada aprobada una devolución y una merma iguales', function () {
      plan.pedidos.forEach(function (pedido, indice) {
        const propios = plan.movimientos.filter(function (movimiento) {
          return movimiento.pedido === indice;
        });
        for (const linea of pedido.lineas) {
          expect(
            propios.filter(function (movimiento) {
              return movimiento.tipo === 'salida' && movimiento.variante === linea.variante;
            }),
          ).toEqual([expect.objectContaining({ cantidad: -linea.cantidad })]);
        }
        for (const devolucion of pedido.devoluciones) {
          const variante = pedido.lineas[devolucion.linea].variante;
          const deLaLinea = propios.filter(function (movimiento) {
            return movimiento.variante === variante && movimiento.tipo !== 'salida';
          });
          if (devolucion.estado === 'aprobada') {
            expect(
              deLaLinea.map(function (movimiento) {
                return [movimiento.tipo, movimiento.cantidad];
              }),
            ).toEqual([
              ['devolucion', devolucion.cantidad],
              ['merma', -devolucion.cantidad],
            ]);
          } else {
            expect(deLaLinea).toEqual([]);
          }
        }
      });
    });

    it('el stock resultante es acumulado, nunca negativo y el final es la entrada menos lo entregado', function () {
      for (const producto of plan.productos) {
        for (const variante of producto.variantes) {
          const clave = `${producto.codigo}|${variante.nombre}`;
          const movimientos = movimientosDe(clave);
          let stock = 0;
          let fecha = 0;
          for (const movimiento of movimientos) {
            expect(movimiento.cantidad).not.toBe(0);
            expect(movimiento.fecha.getTime()).toBeGreaterThanOrEqual(fecha);
            stock += movimiento.cantidad;
            fecha = movimiento.fecha.getTime();
            expect(movimiento.stockResultante).toBe(stock);
            expect(movimiento.stockResultante).toBeGreaterThanOrEqual(0);
          }
          const entregado = suma(
            plan.pedidos.flatMap(function (pedido) {
              return pedido.lineas
                .filter(function (linea) {
                  return linea.variante === clave;
                })
                .map(function (linea) {
                  return linea.cantidad;
                });
            }),
          );
          expect(movimientos[0]).toMatchObject({ tipo: 'entrada', pedido: null });
          expect(variante.stockActual).toBe(movimientos[0].cantidad - entregado);
          expect(variante.stockActual).toBe(stock);
        }
      }
    });

    it('los movimientos salen al costo de la variante y la línea copia precio y costo', function () {
      const costos = new Map<string, number>(
        plan.productos.flatMap(function (producto) {
          return producto.variantes.map(function (variante) {
            return [`${producto.codigo}|${variante.nombre}`, variante.costo] as const;
          });
        }),
      );
      for (const movimiento of plan.movimientos) {
        expect(movimiento.costoUnitario).toBe(costos.get(movimiento.variante));
      }
      for (const pedido of plan.pedidos) {
        for (const linea of pedido.lineas) {
          expect(linea.costoUnitario).toBe(costos.get(linea.variante));
          expect(linea.precioUnitario).toBeGreaterThan(linea.costoUnitario);
        }
      }
    });
  });

  it('los códigos no chocan con los demás datos de demostración', function () {
    const otros = new Set([
      ...generarDemo(AHORA).productos.map(function (producto) {
        return producto.codigo;
      }),
      ...generarInventarioDemo().productos.map(function (producto) {
        return producto.codigo;
      }),
    ]);
    const codigosVariante = new Set(
      generarInventarioDemo().productos.flatMap(function (producto) {
        return producto.variantes.flatMap(function (variante) {
          return variante.codigo ? [variante.codigo] : [];
        });
      }),
    );
    for (const producto of plan.productos) {
      expect(otros.has(producto.codigo)).toBe(false);
      for (const variante of producto.variantes) {
        if (variante.codigo) {
          expect(codigosVariante.has(variante.codigo)).toBe(false);
        }
      }
    }
    const claves = plan.pedidos.map(function (pedido) {
      return pedido.clave;
    });
    expect(new Set(claves).size).toBe(claves.length);
    for (const clave of claves) {
      expect(clave.startsWith('semilla-demo-')).toBe(false);
    }
  });
});

describe('sembrarDevolucionesDemo', function () {
  function crearTx(
    opciones: { productos?: { codigo: string; nombre: string }[]; pedidos?: number } = {},
  ) {
    let siguiente = 100;
    function crearId() {
      siguiente += 1;
      return Promise.resolve({ id: siguiente });
    }
    return {
      $executeRaw: jest.fn().mockResolvedValue(1),
      cliente: {
        findFirst: jest.fn().mockImplementation(function () {
          siguiente += 1;
          return Promise.resolve({ id: siguiente });
        }),
      },
      categoria: { findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 1 }) },
      ubicacion: { findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 1 }) },
      producto: {
        findMany: jest.fn().mockResolvedValue(opciones.productos ?? []),
        create: jest.fn().mockImplementation(crearId),
      },
      precio: { create: jest.fn().mockImplementation(crearId) },
      variante: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(crearId),
      },
      pedido: {
        count: jest.fn().mockResolvedValue(opciones.pedidos ?? 0),
        aggregate: jest.fn().mockResolvedValue({ _max: { numero: 59 } }),
        create: jest.fn().mockImplementation(function (consulta: {
          data: { detalles: { create: { varianteId: number }[] } };
        }) {
          siguiente += 1;
          const id = siguiente;
          return Promise.resolve({
            id,
            detalles: consulta.data.detalles.create.map(function (detalle, posicion) {
              return { id: id * 10 + posicion, varianteId: detalle.varianteId };
            }),
          });
        }),
      },
      factura: {
        aggregate: jest.fn().mockResolvedValue({ _max: { numero: 41 } }),
        create: jest.fn().mockImplementation(crearId),
      },
      pago: { create: jest.fn().mockImplementation(crearId) },
      devolucion: { create: jest.fn().mockImplementation(crearId) },
      movimientoInventario: { create: jest.fn().mockImplementation(crearId) },
    };
  }

  function ejecutar(tx: ReturnType<typeof crearTx>) {
    return sembrarDevolucionesDemo(tx as unknown as Prisma.TransactionClient, USUARIOS);
  }

  function todos() {
    return plan.productos.map(function (producto) {
      return { codigo: producto.codigo, nombre: producto.nombre };
    });
  }

  function escrituras(tx: ReturnType<typeof crearTx>) {
    return [
      tx.producto.create,
      tx.precio.create,
      tx.variante.create,
      tx.pedido.create,
      tx.factura.create,
      tx.pago.create,
      tx.devolucion.create,
      tx.movimientoInventario.create,
      tx.$executeRaw,
    ].reduce(function (total, simulado) {
      return total + simulado.mock.calls.length;
    }, 0);
  }

  it('crea productos, pedidos entregados con factura, pagos, devoluciones con fotos y movimientos', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    expect(tx.producto.create).toHaveBeenCalledTimes(plan.productos.length);
    expect(tx.variante.create).toHaveBeenCalledTimes(3);
    for (const llamadas of [
      tx.producto.create.mock.calls,
      tx.variante.create.mock.calls,
      tx.precio.create.mock.calls,
      tx.movimientoInventario.create.mock.calls,
      tx.devolucion.create.mock.calls,
    ]) {
      for (const [argumentos] of llamadas as [{ data: { empresaId: number } }][]) {
        expect(argumentos.data.empresaId).toBe(EMPRESA_INICIAL_ID);
      }
    }
    expect(tx.pedido.create).toHaveBeenCalledTimes(plan.pedidos.length);
    expect(tx.factura.create).toHaveBeenCalledTimes(plan.pedidos.length);
    expect(tx.pago.create).toHaveBeenCalledTimes(
      suma(
        plan.pedidos.map(function (pedido) {
          return pedido.pagos.length;
        }),
      ),
    );
    expect(tx.devolucion.create).toHaveBeenCalledTimes(devoluciones().length);
    expect(tx.movimientoInventario.create).toHaveBeenCalledTimes(plan.movimientos.length);
    const pedidos = tx.pedido.create.mock.calls.map(function (llamada) {
      return (llamada as [{ data: { estado: string; claveIdempotencia: string } }])[0].data;
    });
    for (const pedido of pedidos) {
      expect(pedido.estado).toBe('entregado');
      expect(pedido.claveIdempotencia.startsWith('semilla-devoluciones-')).toBe(true);
    }
  });

  it('numera pedidos y facturas de forma consecutiva desde los mayores de la empresa', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    expect(
      tx.factura.create.mock.calls.map(function (llamada) {
        return (llamada as [{ data: { numero: number } }])[0].data.numero;
      }),
    ).toEqual(
      plan.pedidos.map(function (_pedido, indice) {
        return 42 + indice;
      }),
    );
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    const numerosPedido = tx.pedido.create.mock.calls.map(function (llamada) {
      return (llamada as [{ data: { numero: number } }])[0].data.numero;
    });
    expect(numerosPedido).toEqual(
      numerosPedido.map(function (_numero, indice) {
        return 60 + indice;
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

  it('guarda cada devolución en la línea de su variante, con su crédito, fotos y resolución', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    const creadas = tx.devolucion.create.mock.calls.map(function (llamada) {
      return (
        llamada as [
          {
            data: {
              pedidoDetalleId: number;
              estado: string;
              montoCredito: number;
              resueltoPorId: number | null;
              fotos: { create: { url: string }[] };
            };
          },
        ]
      )[0].data;
    });
    const esperadas = devoluciones();
    expect(creadas).toHaveLength(esperadas.length);
    creadas.forEach(function (creada, indice) {
      const { devolucion } = esperadas[indice];
      expect(creada.estado).toBe(devolucion.estado);
      expect(creada.montoCredito).toBe(devolucion.montoCredito);
      expect(creada.fotos.create).toHaveLength(devolucion.fotos.length);
      expect(creada.resueltoPorId).toBe(
        devolucion.estado === 'pendiente' ? null : USUARIOS.encargadaId,
      );
      expect(creada.pedidoDetalleId % 10).toBe(devolucion.linea);
    });
    const saldos = tx.factura.create.mock.calls.map(function (llamada) {
      return (llamada as [{ data: { saldo: number; total: number } }])[0].data;
    });
    saldos.forEach(function (factura, indice) {
      expect(factura).toMatchObject({
        total: plan.pedidos[indice].total,
        saldo: plan.pedidos[indice].saldo,
      });
    });
  });

  it('una segunda ejecución no escribe nada', async function () {
    const tx = crearTx({ productos: todos(), pedidos: plan.pedidos.length });

    await ejecutar(tx);

    expect(escrituras(tx)).toBe(0);
    expect(tx.cliente.findFirst).not.toHaveBeenCalled();
  });

  it.each([
    ['faltan pedidos', { productos: todos(), pedidos: 3 }],
    ['faltan productos', { productos: todos().slice(0, 1), pedidos: plan.pedidos.length }],
    ['solo hay pedidos', { productos: [], pedidos: 1 }],
  ])('si %s se detiene sin escribir', async function (_caso, opciones) {
    const tx = crearTx(opciones);

    await expect(ejecutar(tx)).rejects.toThrow('incompletos; no se modificaron');
    expect(escrituras(tx)).toBe(0);
  });

  it('se detiene sin escribir si un código pertenece a otro producto', async function () {
    const tx = crearTx({ productos: [{ codigo: plan.productos[0].codigo, nombre: 'Ajeno' }] });

    await expect(ejecutar(tx)).rejects.toThrow('ya pertenece a otro producto');
    expect(escrituras(tx)).toBe(0);
  });

  it('se detiene sin escribir si un código de variante ya está en uso', async function () {
    const tx = crearTx();
    tx.variante.findMany.mockResolvedValue([{ id: 9, codigo: 'DEMO-202-B' }]);

    await expect(ejecutar(tx)).rejects.toThrow('DEMO-202-B ya está en uso');
    expect(escrituras(tx)).toBe(0);
  });

  it('se detiene sin escribir si falta un cliente de demostración', async function () {
    const tx = crearTx();
    tx.cliente.findFirst.mockResolvedValueOnce({ id: 1 }).mockResolvedValueOnce(null);

    await expect(ejecutar(tx)).rejects.toThrow('Falta el cliente de demostración');
    expect(escrituras(tx)).toBe(0);
  });
});
