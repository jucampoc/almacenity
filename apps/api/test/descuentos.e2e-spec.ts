import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  PaginaCatalogo,
  PedidoCliente,
  ProductoCatalogoDetalle,
  ProductoDetalle,
  RespuestaInicioSesion,
  VarianteCarrito,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { clavesConCosto } from './detector-claves';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const PREFIJO = 'E2E-DESC-';
const RUTA_PRODUCTOS = '/api/inventario/productos';

describe('Descuentos porcentuales (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenCliente: string;
  let tokenDistribuidor: string;
  let categoriaId: number;
  let clienteId: number;
  let secuencia = 0;

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post' | 'patch', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  async function limpiar() {
    const producto = { codigo: { startsWith: PREFIJO } };
    const pedidos = await prisma.pedido.findMany({
      where: { detalles: { some: { variante: { producto } } } },
      select: { id: true },
    });
    const ids = pedidos.map(function (pedido) {
      return pedido.id;
    });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    await prisma.precio.deleteMany({ where: { producto } });
    await prisma.variante.deleteMany({ where: { producto } });
    await prisma.producto.deleteMany({ where: producto });
  }

  async function crearProducto(
    datos: { precio?: number; descuentoPorcentaje?: number | null; variantes?: string[] } = {},
  ): Promise<ProductoDetalle> {
    secuencia += 1;
    const conVariantes = (datos.variantes ?? []).length > 0;
    const cuerpo: Record<string, unknown> = {
      codigo: `${PREFIJO}${secuencia}`,
      nombre: `Producto con descuento ${secuencia}`,
      categoriaId,
      precio: datos.precio ?? 9900,
      manejaVariantes: conVariantes,
      variantes: conVariantes
        ? (datos.variantes as string[]).map(function (nombre) {
            return { nombre, costo: 1000, stockMinimo: 0 };
          })
        : [{ costo: 1000, stockMinimo: 0 }],
    };
    if (datos.descuentoPorcentaje !== undefined) {
      cuerpo.descuentoPorcentaje = datos.descuentoPorcentaje;
    }
    const respuesta = await como(tokenEncargada, 'post', RUTA_PRODUCTOS).send(cuerpo).expect(201);
    const producto = respuesta.body as ProductoDetalle;
    await prisma.variante.updateMany({
      where: { productoId: producto.id },
      data: { stockActual: 50 },
    });
    return producto;
  }

  function varianteDe(producto: ProductoDetalle): number {
    return producto.variantes[0].id;
  }

  async function catalogo(id: number): Promise<ProductoCatalogoDetalle> {
    const respuesta = await request(app.getHttpServer())
      .get(`/api/catalogo/productos/${id}`)
      .expect(200);
    return respuesta.body as ProductoCatalogoDetalle;
  }

  function pedir(varianteId: number, precioEsperado: number, cantidad = 2) {
    return como(tokenCliente, 'post', '/api/ventas/pedidos').send({
      lineas: [{ varianteId, cantidad, precioEsperado }],
      claveIdempotencia: randomUUID(),
    });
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
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    categoriaId = (await prisma.categoria.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
    const usuarioCliente = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000004'),
    });
    clienteId = (await prisma.cliente.findFirstOrThrow({ where: { usuarioId: usuarioCliente.id } }))
      .id;
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
  });

  describe('administración', function () {
    it('crea un producto con descuento y lo devuelve con precio normal, porcentaje y final', async function () {
      const producto = await crearProducto({ precio: 9900, descuentoPorcentaje: 12.5 });

      expect(producto).toMatchObject({
        precioVigente: 9900,
        descuentoPorcentaje: 12.5,
        precioFinal: 8662.5,
      });
      const fila = await prisma.producto.findUniqueOrThrow({ where: { id: producto.id } });
      expect(fila.descuentoPorcentaje?.toString()).toBe('12.5');
    });

    it('sin descuento el precio final es el normal', async function () {
      const producto = await crearProducto();

      expect(producto).toMatchObject({ descuentoPorcentaje: null, precioFinal: 9900 });
    });

    it.each([
      [-1, 'El descuento debe estar entre 0 y 100'],
      [100.01, 'El descuento debe estar entre 0 y 100'],
      [12.345, 'El descuento debe ser un número con máximo 2 decimales'],
      ['10', 'El descuento debe ser un número con máximo 2 decimales'],
    ])('rechaza %p al crear y al editar', async function (valor, mensaje) {
      const producto = await crearProducto();
      secuencia += 1;

      const creacion = await como(tokenEncargada, 'post', RUTA_PRODUCTOS)
        .send({
          codigo: `${PREFIJO}${secuencia}`,
          nombre: 'Inválido',
          categoriaId,
          precio: 100,
          manejaVariantes: false,
          variantes: [{ costo: 1, stockMinimo: 0 }],
          descuentoPorcentaje: valor,
        })
        .expect(400);
      const edicion = await como(tokenEncargada, 'patch', `${RUTA_PRODUCTOS}/${producto.id}`)
        .send({ descuentoPorcentaje: valor })
        .expect(400);

      expect((creacion.body as { message: string[] }).message).toContain(mensaje);
      expect((edicion.body as { message: string[] }).message).toContain(mensaje);
    });

    it('edita, deja en 0 y quita el descuento', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 10 });
      const ruta = `${RUTA_PRODUCTOS}/${producto.id}`;

      const cambiado = await como(tokenEncargada, 'patch', ruta)
        .send({ descuentoPorcentaje: 33.33 })
        .expect(200);
      expect(cambiado.body).toMatchObject({ descuentoPorcentaje: 33.33, precioFinal: 6600.33 });

      const sinCambio = await como(tokenEncargada, 'patch', ruta)
        .send({ nombre: 'Otro' })
        .expect(200);
      expect(sinCambio.body).toMatchObject({ descuentoPorcentaje: 33.33 });

      const enCero = await como(tokenEncargada, 'patch', ruta)
        .send({ descuentoPorcentaje: 0 })
        .expect(200);
      expect(enCero.body).toMatchObject({ descuentoPorcentaje: 0, precioFinal: 9900 });

      const quitado = await como(tokenEncargada, 'patch', ruta)
        .send({ descuentoPorcentaje: null })
        .expect(200);
      expect(quitado.body).toMatchObject({ descuentoPorcentaje: null, precioFinal: 9900 });
    });

    it('el distribuidor no puede cambiar el descuento', async function () {
      const producto = await crearProducto();

      await como(tokenDistribuidor, 'patch', `${RUTA_PRODUCTOS}/${producto.id}`)
        .send({ descuentoPorcentaje: 50 })
        .expect(403);
    });
  });

  describe('catálogo', function () {
    it('publica el precio final, el normal y el porcentaje, sin costos', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 15 });

      const detalle = await catalogo(producto.id);
      const lista = await request(app.getHttpServer())
        .get(`/api/catalogo/productos?busqueda=${encodeURIComponent(producto.codigo)}`)
        .expect(200);

      expect(detalle).toMatchObject({ precio: 8415, precioNormal: 9900, descuentoPorcentaje: 15 });
      expect((lista.body as PaginaCatalogo).productos[0]).toMatchObject({
        precio: 8415,
        precioNormal: 9900,
        descuentoPorcentaje: 15,
      });
      expect(clavesConCosto(detalle)).toEqual([]);
    });

    it('con 0 % se publica sin descuento', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 0 });

      expect(await catalogo(producto.id)).toMatchObject({
        precio: 9900,
        precioNormal: 9900,
        descuentoPorcentaje: null,
      });
    });

    it('todas las variantes comparten el precio final en la revalidación del carrito', async function () {
      const producto = await crearProducto({
        descuentoPorcentaje: 20,
        variantes: ['Rojo', 'Azul'],
      });
      const ids = producto.variantes
        .map(function (variante) {
          return variante.id;
        })
        .join(',');

      const respuesta = await request(app.getHttpServer())
        .get(`/api/catalogo/variantes?ids=${ids}`)
        .expect(200);

      const variantes = respuesta.body as VarianteCarrito[];
      expect(variantes).toHaveLength(2);
      for (const variante of variantes) {
        expect(variante).toMatchObject({
          precio: 7920,
          precioNormal: 9900,
          descuentoPorcentaje: 20,
        });
      }
    });

    it('aplica el descuento al precio programado cuando entra en vigor', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 10 });
      const usuario = await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial('3000000001'),
      });
      const programado = await prisma.precio.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: producto.id,
          precio: 20000,
          vigenteDesde: new Date(Date.now() + 86_400_000),
          usuarioId: usuario.id,
        },
      });
      expect(await catalogo(producto.id)).toMatchObject({ precio: 8910, precioNormal: 9900 });

      await prisma.precio.update({
        where: { id: programado.id },
        data: { vigenteDesde: new Date() },
      });

      expect(await catalogo(producto.id)).toMatchObject({ precio: 18000, precioNormal: 20000 });
    });
  });

  describe('pedidos', function () {
    it('el cliente pide al precio final y la línea guarda ese precio', async function () {
      const producto = await crearProducto({ precio: 9999.99, descuentoPorcentaje: 33.33 });

      const respuesta = await pedir(varianteDe(producto), 6666.99, 3).expect(201);

      const pedido = respuesta.body as PedidoCliente;
      expect(pedido.total).toBe(20000.97);
      expect(pedido.lineas[0]).toMatchObject({ precioUnitario: 6666.99, subtotal: 20000.97 });
      const detalle = await prisma.pedidoDetalle.findFirstOrThrow({
        where: { pedidoId: pedido.id },
      });
      expect(detalle.precioUnitario.toString()).toBe('6666.99');
    });

    it('el precio normal de un producto rebajado responde 409 con el final', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 10 });

      const respuesta = await pedir(varianteDe(producto), 9900).expect(409);

      expect(respuesta.body).toMatchObject({
        lineas: [{ varianteId: varianteDe(producto), precioEsperado: 9900, precioActual: 8910 }],
      });
    });

    it('el personal crea pedidos con la misma regla de precio final', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 25 });

      await como(tokenEncargada, 'post', '/api/ventas/pedidos/por-cliente')
        .send({
          clienteId,
          lineas: [{ varianteId: varianteDe(producto), cantidad: 1, precioEsperado: 9900 }],
          claveIdempotencia: randomUUID(),
        })
        .expect(409);
      const creado = await como(tokenEncargada, 'post', '/api/ventas/pedidos/por-cliente')
        .send({
          clienteId,
          lineas: [{ varianteId: varianteDe(producto), cantidad: 1, precioEsperado: 7425 }],
          claveIdempotencia: randomUUID(),
        })
        .expect(201);

      expect((creado.body as PedidoCliente).total).toBe(7425);
    });

    it('si el descuento cambia o se quita antes de confirmar, exige revisar el precio', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 10 });
      const ruta = `${RUTA_PRODUCTOS}/${producto.id}`;

      await como(tokenEncargada, 'patch', ruta).send({ descuentoPorcentaje: 20 }).expect(200);
      const cambiado = await pedir(varianteDe(producto), 8910).expect(409);
      expect(cambiado.body).toMatchObject({ lineas: [{ precioActual: 7920 }] });

      await como(tokenEncargada, 'patch', ruta).send({ descuentoPorcentaje: null }).expect(200);
      const quitado = await pedir(varianteDe(producto), 7920).expect(409);
      expect(quitado.body).toMatchObject({ lineas: [{ precioActual: 9900 }] });

      await pedir(varianteDe(producto), 9900).expect(201);
    });

    it('cambiar o quitar el descuento no altera los pedidos ya creados', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 10 });
      const ruta = `${RUTA_PRODUCTOS}/${producto.id}`;
      const pedido = (await pedir(varianteDe(producto), 8910).expect(201)).body as PedidoCliente;

      await como(tokenEncargada, 'patch', ruta).send({ descuentoPorcentaje: 50 }).expect(200);
      await como(tokenEncargada, 'patch', ruta).send({ descuentoPorcentaje: null }).expect(200);

      const guardado = await prisma.pedido.findUniqueOrThrow({
        where: { id: pedido.id },
        include: { detalles: true },
      });
      expect(guardado.total.toString()).toBe('17820');
      expect(guardado.detalles[0].precioUnitario.toString()).toBe('8910');
      const miPedido = await como(
        tokenCliente,
        'get',
        `/api/ventas/mis-pedidos/${pedido.numero}`,
      ).expect(200);
      expect(miPedido.body).toMatchObject({ total: 17820, lineas: [{ precioUnitario: 8910 }] });
    });

    it('con 100 % de descuento el pedido queda en 0', async function () {
      const producto = await crearProducto({ descuentoPorcentaje: 100 });

      const respuesta = await pedir(varianteDe(producto), 0).expect(201);

      expect((respuesta.body as PedidoCliente).total).toBe(0);
    });
  });
});
