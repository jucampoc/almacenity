import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  AlertaStock,
  ProductoDetalleConCostos,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MovimientosService } from './../src/inventario/movimientos/movimientos.service';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const PREFIJO = 'E2E-SI-';
const RUTA = '/api/inventario/productos';

describe('Stock inicial al crear productos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenDueno: string;
  let idEncargada: number;
  let categoriaId: number;
  let secuencia = 0;

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function codigo(): string {
    secuencia += 1;
    return `${PREFIJO}${secuencia}`;
  }

  function crear(token: string, cuerpo: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post(RUTA)
      .set('Authorization', `Bearer ${token}`)
      .send({ nombre: 'Producto stock inicial', categoriaId, precio: 5000, ...cuerpo });
  }

  function movimientosDe(codigoProducto: string) {
    return prisma.movimientoInventario.findMany({
      where: { variante: { producto: { codigo: codigoProducto } } },
      include: { variante: true },
      orderBy: { id: 'asc' },
    });
  }

  async function limpiar() {
    const producto = { codigo: { startsWith: PREFIJO } };
    await prisma.movimientoInventario.deleteMany({ where: { variante: { producto } } });
    await prisma.precio.deleteMany({ where: { producto } });
    await prisma.variante.deleteMany({ where: { producto } });
    await prisma.producto.deleteMany({ where: producto });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiar();
    tokenEncargada = await entrar('3000000001');
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    categoriaId = (await prisma.categoria.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
  });

  it('sin variantes registra la entrada inicial con usuario, costo y stock resultante', async function () {
    const cod = codigo();

    const respuesta = await crear(tokenEncargada, {
      codigo: cod,
      manejaVariantes: false,
      variantes: [{ costo: 1500.5, stockMinimo: 2, stockInicial: 12 }],
    }).expect(201);

    const producto = respuesta.body as ProductoDetalleConCostos;
    expect(producto.stockDisponibleTotal).toBe(12);
    expect(producto.variantes[0]).toMatchObject({
      stockActual: 12,
      stockMinimo: 2,
      costoPromedio: 1500.5,
    });
    const movimientos = await movimientosDe(cod);
    expect(movimientos).toHaveLength(1);
    expect(movimientos[0]).toMatchObject({
      tipo: 'entrada',
      cantidad: 12,
      stockResultante: 12,
      usuarioId: idEncargada,
      motivo: 'Stock inicial',
      origen: 'persona',
    });
    expect(movimientos[0].costoUnitario?.toString()).toBe('1500.5');
  });

  it('con variantes registra una entrada por variante con stock y ninguna para las que empiezan en 0', async function () {
    const cod = codigo();

    const respuesta = await crear(tokenEncargada, {
      codigo: cod,
      manejaVariantes: true,
      variantes: [
        { nombre: 'Rojo', costo: 1000, stockMinimo: 1, stockInicial: 5 },
        { nombre: 'Azul', costo: 1200, stockMinimo: 1, stockInicial: 0 },
        { nombre: 'Verde', costo: 1300, stockMinimo: 1 },
      ],
    }).expect(201);

    const producto = respuesta.body as ProductoDetalleConCostos;
    expect(
      producto.variantes.map(function (variante) {
        return [variante.nombre, variante.stockActual];
      }),
    ).toEqual([
      ['Rojo', 5],
      ['Azul', 0],
      ['Verde', 0],
    ]);
    const movimientos = await movimientosDe(cod);
    expect(movimientos).toHaveLength(1);
    expect(movimientos[0]).toMatchObject({ cantidad: 5, stockResultante: 5 });
    expect(movimientos[0].variante.nombre).toBe('Rojo');
    expect(movimientos[0].costoUnitario?.toString()).toBe('1000');
  });

  it('el historial del producto muestra la entrada inicial', async function () {
    const cod = codigo();
    const respuesta = await crear(tokenEncargada, {
      codigo: cod,
      manejaVariantes: false,
      variantes: [{ costo: 800, stockMinimo: 0, stockInicial: 4 }],
    }).expect(201);
    const id = (respuesta.body as ProductoDetalleConCostos).id;

    const historial = await request(app.getHttpServer())
      .get(`${RUTA}/${id}/movimientos`)
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .expect(200);

    expect((historial.body as { movimientos: unknown[] }).movimientos).toEqual([
      expect.objectContaining({ tipo: 'entrada', cantidad: 4, stockResultante: 4 }),
    ]);
  });

  it('la alerta de stock refleja el stock inicial', async function () {
    const bajo = codigo();
    const suficiente = codigo();
    await crear(tokenEncargada, {
      codigo: bajo,
      manejaVariantes: false,
      variantes: [{ costo: 100, stockMinimo: 10, stockInicial: 3 }],
    }).expect(201);
    await crear(tokenEncargada, {
      codigo: suficiente,
      manejaVariantes: false,
      variantes: [{ costo: 100, stockMinimo: 10, stockInicial: 20 }],
    }).expect(201);

    const respuesta = await request(app.getHttpServer())
      .get('/api/inventario/alertas-stock')
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .expect(200);

    const codigos = (respuesta.body as AlertaStock[]).map(function (alerta) {
      return alerta.producto.codigo;
    });
    expect(codigos).toContain(bajo);
    expect(codigos).not.toContain(suficiente);
    const alerta = (respuesta.body as AlertaStock[]).find(function (fila) {
      return fila.producto.codigo === bajo;
    });
    expect(alerta).toMatchObject({ stockActual: 3, faltante: 7 });
  });

  it.each([
    [-1, 'El stock inicial no puede ser negativo'],
    [1.5, 'El stock inicial debe ser un número entero'],
    ['3', 'El stock inicial debe ser un número entero'],
  ])('rechaza %p con 400 y no crea el producto', async function (valor, mensaje) {
    const cod = codigo();

    const respuesta = await crear(tokenEncargada, {
      codigo: cod,
      manejaVariantes: false,
      variantes: [{ costo: 100, stockMinimo: 0, stockInicial: valor }],
    }).expect(400);

    expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
    expect(await prisma.producto.count({ where: { codigo: cod } })).toBe(0);
  });

  describe('permisos', function () {
    it('quien crea productos pero no registra entradas no puede indicar stock inicial', async function () {
      const cod = codigo();

      const respuesta = await crear(tokenDueno, {
        codigo: cod,
        manejaVariantes: false,
        variantes: [{ costo: 100, stockMinimo: 0, stockInicial: 5 }],
      }).expect(403);

      expect((respuesta.body as { message: string }).message).toMatch(/stock inicial/);
      expect(await prisma.producto.count({ where: { codigo: cod } })).toBe(0);
    });

    it('esa misma persona sí crea el producto con stock inicial en 0', async function () {
      const cod = codigo();

      await crear(tokenDueno, {
        codigo: cod,
        manejaVariantes: false,
        variantes: [{ costo: 100, stockMinimo: 0, stockInicial: 0 }],
      }).expect(201);

      expect(await movimientosDe(cod)).toHaveLength(0);
    });
  });

  it('si falla una entrada no queda el producto, ni sus variantes, ni movimientos', async function () {
    const cod = codigo();
    const servicio = app.get(MovimientosService);
    const original = servicio.aplicarMovimientos.bind(servicio);
    jest
      .spyOn(servicio, 'aplicarMovimientos')
      .mockImplementationOnce(async function (tx, lineas, contexto) {
        await original(tx, lineas, contexto);
        throw new Error('falla simulada después de la entrada');
      });

    await crear(tokenEncargada, {
      codigo: cod,
      manejaVariantes: true,
      variantes: [
        { nombre: 'Rojo', costo: 100, stockMinimo: 0, stockInicial: 2 },
        { nombre: 'Azul', costo: 100, stockMinimo: 0, stockInicial: 3 },
      ],
    }).expect(500);

    expect(await prisma.producto.count({ where: { codigo: cod } })).toBe(0);
    expect(await prisma.variante.count({ where: { producto: { codigo: cod } } })).toBe(0);
    expect(await movimientosDe(cod)).toHaveLength(0);
  });
});
