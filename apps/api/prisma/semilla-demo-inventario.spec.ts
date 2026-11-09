import { Prisma } from '../src/generated/prisma/client';
import { calcularCostoPromedio } from '../src/inventario/movimientos/costo-promedio';
import { generarDemo, STOCK_INICIAL } from './semilla-demo';
import {
  generarInventarioDemo,
  sembrarInventarioDemo,
  type ProductoInventarioDemo,
  type VarianteInventarioDemo,
} from './semilla-demo-inventario';

const plan = generarInventarioDemo();

function visibles(): ProductoInventarioDemo[] {
  return plan.productos.filter(function (producto) {
    return (
      producto.activo &&
      producto.variantes.some(function (variante) {
        return variante.activo;
      })
    );
  });
}

function variantes(): VarianteInventarioDemo[] {
  return plan.productos.flatMap(function (producto) {
    return producto.variantes;
  });
}

function enAlerta(): VarianteInventarioDemo[] {
  return plan.productos.flatMap(function (producto) {
    if (!producto.activo) {
      return [];
    }
    return producto.variantes.filter(function (variante) {
      return (
        variante.activo && variante.stockMinimo > 0 && variante.stockActual < variante.stockMinimo
      );
    });
  });
}

describe('generarInventarioDemo', function () {
  it('es determinista', function () {
    expect(generarInventarioDemo()).toEqual(plan);
  });

  it('tiene más productos visibles que la página inicial del catálogo', function () {
    expect(visibles().length).toBeGreaterThanOrEqual(30);
    expect(visibles().length).toBeGreaterThan(24);
  });

  it('los códigos de producto y de variante no se repiten ni chocan con los demás de demostración', function () {
    const codigos = plan.productos.map(function (producto) {
      return producto.codigo;
    });
    const codigosVariante = variantes().flatMap(function (variante) {
      return variante.codigo ? [variante.codigo] : [];
    });

    expect(new Set(codigos).size).toBe(codigos.length);
    expect(new Set(codigosVariante).size).toBe(codigosVariante.length);
    for (const codigo of ['DEMO-01', 'DEMO-02', 'DEMO-03', 'DEMO-04']) {
      expect(codigos).not.toContain(codigo);
    }
  });

  it('usa varias categorías y ubicaciones, y deja productos sin ubicación', function () {
    const categorias = new Set(
      visibles().map(function (producto) {
        return producto.categoria;
      }),
    );
    const ubicaciones = new Set(
      visibles().flatMap(function (producto) {
        return producto.ubicacion
          ? [`${producto.ubicacion.cuarto}|${producto.ubicacion.caja}`]
          : [];
      }),
    );

    expect(categorias.size).toBe(plan.categorias.length);
    expect(categorias.size).toBeGreaterThanOrEqual(5);
    expect(ubicaciones.size).toBe(plan.ubicaciones.length);
    expect(
      visibles().filter(function (producto) {
        return producto.ubicacion === null;
      }).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it('marca maneja variantes según su cantidad y no repite variantes en un producto', function () {
    let con = 0;
    let sin = 0;
    for (const producto of plan.productos) {
      const nombres = producto.variantes.map(function (variante) {
        return variante.nombre;
      });
      expect(new Set(nombres).size).toBe(nombres.length);
      expect(producto.manejaVariantes).toBe(nombres.length > 1);
      if (producto.manejaVariantes) {
        con += 1;
      } else {
        sin += 1;
        expect(nombres).toEqual(['Única']);
      }
    }
    expect(con).toBeGreaterThan(0);
    expect(sin).toBeGreaterThan(0);
  });

  it('cubre stock normal, bajo, agotado, en el límite y sin mínimo', function () {
    const escenarios = new Set(
      variantes().map(function (variante) {
        return variante.escenario;
      }),
    );

    expect(escenarios).toEqual(new Set(['normal', 'bajo', 'agotado', 'limite', 'sin_minimo']));
  });

  it('los niveles de stock corresponden a cada escenario', function () {
    for (const variante of variantes()) {
      if (variante.escenario === 'agotado') {
        expect(variante.stockActual).toBe(0);
      } else if (variante.escenario === 'bajo') {
        expect(variante.stockActual).toBeGreaterThan(0);
        expect(variante.stockActual).toBeLessThan(variante.stockMinimo);
      } else if (variante.escenario === 'limite') {
        expect(variante.stockActual).toBe(variante.stockMinimo);
      } else if (variante.escenario === 'sin_minimo') {
        expect(variante.stockMinimo).toBe(0);
      } else {
        expect(variante.stockActual).toBeGreaterThan(variante.stockMinimo);
      }
    }
  });

  it('hay suficientes alertas y solo cuentan variantes y productos activos', function () {
    expect(enAlerta().length).toBeGreaterThanOrEqual(20);
    const nombres = enAlerta().map(function (variante) {
      return variante.nombre;
    });
    expect(nombres).not.toContain('Descontinuada');
  });

  it('los movimientos explican el stock final con cantidades distintas de cero', function () {
    for (const variante of variantes()) {
      let stock = 0;
      for (const movimiento of variante.movimientos) {
        expect(movimiento.cantidad).not.toBe(0);
        stock += movimiento.cantidad;
        expect(stock).toBeGreaterThanOrEqual(0);
        expect(movimiento.stockResultante).toBe(stock);
      }
      expect(stock).toBe(variante.stockActual);
      expect(variante.movimientos[0].tipo).toBe('entrada');
    }
  });

  it('las salidas tienen cantidad negativa y el precio es anterior a los movimientos', function () {
    for (const variante of variantes()) {
      for (const movimiento of variante.movimientos) {
        if (movimiento.tipo === 'salida') {
          expect(movimiento.cantidad).toBeLessThan(0);
        }
        expect(movimiento.fecha.getTime()).toBeGreaterThan(plan.fechaPrecio.getTime());
      }
    }
  });

  it('cada producto tiene precio positivo y ningún costo lo supera', function () {
    for (const producto of plan.productos) {
      expect(producto.precio).toBeGreaterThan(0);
      for (const variante of producto.variantes) {
        expect(variante.costoPromedio).toBeGreaterThan(0);
        expect(variante.costoPromedio).toBeLessThanOrEqual(producto.precio);
        for (const movimiento of variante.movimientos) {
          expect(movimiento.costoUnitario).toBeGreaterThan(0);
          expect(movimiento.costoUnitario).toBeLessThanOrEqual(producto.precio);
        }
      }
    }
  });

  it('el costo promedio final resulta de las entradas y las salidas salen al promedio vigente', function () {
    for (const variante of variantes()) {
      let stock = 0;
      let promedio = new Prisma.Decimal(0);
      for (const movimiento of variante.movimientos) {
        if (movimiento.tipo === 'entrada') {
          promedio = calcularCostoPromedio(
            stock,
            promedio,
            movimiento.cantidad,
            new Prisma.Decimal(movimiento.costoUnitario),
          );
        } else {
          expect(movimiento.costoUnitario).toBe(promedio.toNumber());
        }
        stock += movimiento.cantidad;
      }
      expect(variante.costoPromedio).toBe(promedio.toNumber());
    }
  });

  it('las fechas de cada variante no retroceden y varían entre productos', function () {
    for (const variante of variantes()) {
      for (let indice = 1; indice < variante.movimientos.length; indice++) {
        expect(variante.movimientos[indice].fecha.getTime()).toBeGreaterThanOrEqual(
          variante.movimientos[indice - 1].fecha.getTime(),
        );
      }
    }
    const dias = new Set(
      variantes().flatMap(function (variante) {
        return variante.movimientos.map(function (movimiento) {
          return movimiento.fecha.toISOString().slice(0, 10);
        });
      }),
    );
    expect(dias.size).toBeGreaterThan(40);
  });

  it('las fechas de los movimientos no son futuras respecto a la fecha de la semilla', function () {
    for (const variante of variantes()) {
      for (const movimiento of variante.movimientos) {
        expect(movimiento.fecha.getTime()).toBeLessThan(
          new Date('2026-11-01T00:00:00.000Z').getTime(),
        );
      }
    }
  });

  describe('producto con historial largo', function () {
    function historial(): ProductoInventarioDemo {
      return plan.productos.find(function (producto) {
        return producto.codigo === 'DEMO-134';
      }) as ProductoInventarioDemo;
    }

    function movimientos() {
      return historial().variantes.flatMap(function (variante) {
        return variante.movimientos;
      });
    }

    it('es visible y tiene al menos 51 movimientos entre sus variantes', function () {
      expect(visibles()).toContain(historial());
      expect(historial().variantes.length).toBeGreaterThan(1);
      expect(movimientos().length).toBeGreaterThanOrEqual(51);
    });

    it('mezcla entradas y salidas con fechas variadas', function () {
      const tipos = movimientos().map(function (movimiento) {
        return movimiento.tipo;
      });
      const dias = new Set(
        movimientos().map(function (movimiento) {
          return movimiento.fecha.toISOString().slice(0, 10);
        }),
      );

      expect(
        tipos.filter(function (tipo) {
          return tipo === 'salida';
        }).length,
      ).toBeGreaterThanOrEqual(10);
      expect(
        tipos.filter(function (tipo) {
          return tipo === 'entrada';
        }).length,
      ).toBeGreaterThanOrEqual(10);
      expect(dias.size).toBeGreaterThanOrEqual(30);
    });

    it('incluye movimientos con la misma fecha para probar el desempate del cursor', function () {
      const instantes = movimientos().map(function (movimiento) {
        return movimiento.fecha.getTime();
      });

      expect(new Set(instantes).size).toBeLessThan(instantes.length);
    });

    it('usa varios costos de entrada y termina con stock sobre el mínimo', function () {
      for (const variante of historial().variantes) {
        const costos = new Set(
          variante.movimientos
            .filter(function (movimiento) {
              return movimiento.tipo === 'entrada';
            })
            .map(function (movimiento) {
              return movimiento.costoUnitario;
            }),
        );
        expect(costos.size).toBeGreaterThan(1);
        expect(variante.stockActual).toBeGreaterThan(variante.stockMinimo);
      }
    });
  });

  it('las reservas de los pedidos de demostración no superan el stock de sus productos', function () {
    const reservado = new Map<string, number>();
    for (const pedido of generarDemo(new Date('2026-11-09T15:00:00.000Z')).pedidos) {
      if (pedido.estado === 'cancelado') {
        continue;
      }
      for (const linea of pedido.lineas) {
        const clave = `${linea.codigo}|${linea.variante}`;
        reservado.set(clave, (reservado.get(clave) ?? 0) + linea.cantidad);
      }
    }
    const codigosInventario = new Set(
      plan.productos.map(function (producto) {
        return producto.codigo;
      }),
    );
    for (const [clave, cantidad] of reservado) {
      expect(codigosInventario.has(clave.split('|')[0])).toBe(false);
      expect(cantidad).toBeLessThanOrEqual(STOCK_INICIAL);
    }
  });

  it('incluye un producto inactivo que no se ve en el catálogo', function () {
    expect(plan.productos.length - visibles().length).toBe(1);
  });
});

describe('sembrarInventarioDemo', function () {
  function crearTx(existentes: { codigo: string; nombre: string }[] = []) {
    let siguiente = 0;
    function crearId() {
      siguiente += 1;
      return Promise.resolve({ id: siguiente });
    }
    return {
      categoria: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(crearId),
      },
      ubicacion: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(crearId),
      },
      producto: {
        findMany: jest.fn().mockResolvedValue(existentes),
        create: jest.fn().mockImplementation(crearId),
      },
      precio: { create: jest.fn().mockResolvedValue({}) },
      variante: { create: jest.fn().mockImplementation(crearId) },
      movimientoInventario: { create: jest.fn().mockResolvedValue({}) },
    };
  }

  function ejecutar(tx: ReturnType<typeof crearTx>) {
    return sembrarInventarioDemo(tx as unknown as Prisma.TransactionClient, 7);
  }

  function todos() {
    return plan.productos.map(function (producto) {
      return { codigo: producto.codigo, nombre: producto.nombre };
    });
  }

  it('crea todo lo planeado', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    expect(tx.categoria.create).toHaveBeenCalledTimes(plan.categorias.length);
    expect(tx.ubicacion.create).toHaveBeenCalledTimes(plan.ubicaciones.length);
    expect(tx.producto.create).toHaveBeenCalledTimes(plan.productos.length);
    expect(tx.precio.create).toHaveBeenCalledTimes(plan.productos.length);
    expect(tx.variante.create).toHaveBeenCalledTimes(variantes().length);
    expect(tx.movimientoInventario.create).toHaveBeenCalledTimes(
      variantes().reduce(function (suma, variante) {
        return suma + variante.movimientos.length;
      }, 0),
    );
  });

  it('una segunda ejecución no escribe nada', async function () {
    const tx = crearTx(todos());

    await ejecutar(tx);

    expect(tx.categoria.create).not.toHaveBeenCalled();
    expect(tx.ubicacion.create).not.toHaveBeenCalled();
    expect(tx.producto.create).not.toHaveBeenCalled();
    expect(tx.precio.create).not.toHaveBeenCalled();
    expect(tx.variante.create).not.toHaveBeenCalled();
    expect(tx.movimientoInventario.create).not.toHaveBeenCalled();
  });

  it('solo completa los productos que faltan', async function () {
    const tx = crearTx(todos().slice(0, 30));

    await ejecutar(tx);

    expect(tx.producto.create).toHaveBeenCalledTimes(plan.productos.length - 30);
  });

  it('reutiliza categorías y ubicaciones existentes sin crearlas ni modificarlas', async function () {
    const tx = crearTx();
    tx.categoria.findFirst.mockResolvedValue({ id: 900 });
    tx.ubicacion.findUnique.mockResolvedValue({ id: 800 });

    await ejecutar(tx);

    expect(tx.categoria.create).not.toHaveBeenCalled();
    expect(tx.ubicacion.create).not.toHaveBeenCalled();
    expect(tx.categoria.findFirst).toHaveBeenCalledWith({
      where: { nombre: { equals: 'Demo Limpieza', mode: 'insensitive' } },
    });
  });

  it('se detiene sin escribir si un código pertenece a otro producto', async function () {
    const tx = crearTx([{ codigo: 'DEMO-105', nombre: 'Producto ajeno' }]);

    await expect(ejecutar(tx)).rejects.toThrow('ya pertenece a otro producto');
    expect(tx.producto.create).not.toHaveBeenCalled();
    expect(tx.categoria.create).not.toHaveBeenCalled();
  });

  it('registra el stock, el costo y el autor de cada movimiento', async function () {
    const tx = crearTx();

    await ejecutar(tx);

    const llamadas = tx.movimientoInventario.create.mock.calls as [
      { data: { usuarioId: number; tipo: string; costoUnitario: number } },
    ][];
    const variantesCreadas = tx.variante.create.mock.calls as [
      { data: { stockReservado: number } },
    ][];
    for (const [{ data }] of variantesCreadas) {
      expect(data.stockReservado).toBe(0);
    }
    for (const [{ data }] of llamadas) {
      expect(data.usuarioId).toBe(7);
      expect(data.costoUnitario).toBeGreaterThan(0);
      expect(['entrada', 'salida']).toContain(data.tipo);
    }
  });
});
