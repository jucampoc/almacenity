import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  DetallePedidoCliente,
  LineaSolicitudPedido,
  PaginaMisPedidos,
  PedidoCliente,
  RespuestaInicioSesion,
  VarianteCarrito,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { buscarClaves, clavesConCosto } from './detector-claves';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA_MIS_PEDIDOS = '/api/ventas/mis-pedidos';
const TELEFONO_SEGUNDO_CLIENTE = '3059880002';
const CODIGOS = ['P-001', 'P-003', 'P-005'];
const PATRON_CREADOR = /creadoPor|creado_por/i;

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
}

describe('Mis pedidos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenCliente: string;
  let tokenSegundoCliente: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  const variantes: Record<string, number> = {};
  const respaldo: EstadoVariante[] = [];
  const idsPedidos: number[] = [];
  const idsPrecios: number[] = [];
  const pedidosCliente: PedidoCliente[] = [];
  let pedidoSegundoCliente: PedidoCliente;

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function precioDe(varianteId: number): Promise<number> {
    const respuesta = await request(app.getHttpServer())
      .get(`/api/catalogo/variantes?ids=${varianteId}`)
      .expect(200);
    return (respuesta.body as VarianteCarrito[])[0].precio;
  }

  async function crearPedido(token: string, cantidades: Record<string, number>) {
    const lineas: LineaSolicitudPedido[] = [];
    for (const [codigo, cantidad] of Object.entries(cantidades)) {
      const varianteId = variantes[codigo];
      lineas.push({ varianteId, cantidad, precioEsperado: await precioDe(varianteId) });
    }
    const respuesta = await request(app.getHttpServer())
      .post('/api/ventas/pedidos')
      .set('Authorization', `Bearer ${token}`)
      .send({ lineas, claveIdempotencia: randomUUID() })
      .expect(201);
    const pedido = respuesta.body as PedidoCliente;
    idsPedidos.push(pedido.id);
    return pedido;
  }

  function consultar(token: string, ruta: string) {
    return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
  }

  async function listar(token: string, consulta = ''): Promise<PaginaMisPedidos> {
    const respuesta = await consultar(token, `${RUTA_MIS_PEDIDOS}${consulta}`).expect(200);
    return respuesta.body as PaginaMisPedidos;
  }

  function numeros(pagina: PaginaMisPedidos): number[] {
    return pagina.pedidos.map(function (pedido) {
      return pedido.numero;
    });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    tokenCliente = await entrar('3000000004');
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');

    const registro = await request(app.getHttpServer())
      .post('/api/seguridad/registro')
      .send({
        nombre: 'Segundo cliente mis pedidos',
        telefono: TELEFONO_SEGUNDO_CLIENTE,
        direccion: 'Calle 3 # 3-03',
        contrasena: CONTRASENA_SEMILLA,
      })
      .expect(201);
    tokenSegundoCliente = (registro.body as RespuestaInicioSesion).tokenAcceso;

    for (const codigo of CODIGOS) {
      const variante = await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo } },
        orderBy: { id: 'asc' },
      });
      variantes[codigo] = variante.id;
      respaldo.push({
        id: variante.id,
        stockActual: variante.stockActual,
        stockReservado: variante.stockReservado,
      });
    }

    pedidosCliente.push(await crearPedido(tokenCliente, { 'P-001': 2, 'P-003': 1 }));
    pedidosCliente.push(await crearPedido(tokenCliente, { 'P-005': 3 }));
    pedidosCliente.push(await crearPedido(tokenCliente, { 'P-001': 1, 'P-003': 2, 'P-005': 1 }));
    pedidoSegundoCliente = await crearPedido(tokenSegundoCliente, { 'P-001': 4 });
    await prisma.pedido.update({
      where: { id: pedidosCliente[1].id },
      data: { estado: 'cancelado' },
    });
  });

  afterAll(async function () {
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: idsPedidos } } });
    await prisma.pedido.deleteMany({ where: { id: { in: idsPedidos } } });
    await prisma.precio.deleteMany({ where: { id: { in: idsPrecios } } });
    for (const guardado of respaldo) {
      await prisma.variante.update({
        where: { id: guardado.id },
        data: { stockActual: guardado.stockActual, stockReservado: guardado.stockReservado },
      });
    }
    await prisma.cliente.deleteMany({ where: { telefono: TELEFONO_SEGUNDO_CLIENTE } });
    await prisma.usuario.deleteMany({ where: { telefono: TELEFONO_SEGUNDO_CLIENTE } });
    await app.close();
  });

  describe('listado', function () {
    it('cada cliente solo ve sus pedidos, del más reciente al más antiguo', async function () {
      const propio = await listar(tokenCliente);
      const ajeno = await listar(tokenSegundoCliente);

      expect(numeros(propio)).toEqual([
        pedidosCliente[2].numero,
        pedidosCliente[1].numero,
        pedidosCliente[0].numero,
      ]);
      expect(propio).toMatchObject({ total: 3, pagina: 1, porPagina: 20, totalPaginas: 1 });
      expect(numeros(ajeno)).toEqual([pedidoSegundoCliente.numero]);
    });

    it('cada resumen trae fecha, estado, total, unidades y cantidad de líneas', async function () {
      const pagina = await listar(tokenCliente);

      expect(pagina.pedidos[0]).toEqual({
        numero: pedidosCliente[2].numero,
        fecha: pedidosCliente[2].fecha,
        estado: 'pendiente',
        total: pedidosCliente[2].total,
        unidades: 4,
        lineas: 3,
      });
      expect(pagina.pedidos[1]).toMatchObject({ estado: 'cancelado', unidades: 3, lineas: 1 });
      expect(pagina.pedidos[2]).toMatchObject({ unidades: 3, lineas: 2 });
    });

    it('filtra por estado', async function () {
      expect(numeros(await listar(tokenCliente, '?estado=cancelado'))).toEqual([
        pedidosCliente[1].numero,
      ]);
      const pendientes = await listar(tokenCliente, '?estado=pendiente');
      expect(numeros(pendientes)).toEqual([pedidosCliente[2].numero, pedidosCliente[0].numero]);
      expect(pendientes.total).toBe(2);
      expect((await listar(tokenCliente, '?estado=entregado')).pedidos).toEqual([]);
    });

    it('pagina sin repetir pedidos', async function () {
      const primera = await listar(tokenCliente, '?porPagina=2');
      const segunda = await listar(tokenCliente, '?porPagina=2&pagina=2');
      const tercera = await listar(tokenCliente, '?porPagina=2&pagina=3');

      expect(primera).toMatchObject({ total: 3, pagina: 1, porPagina: 2, totalPaginas: 2 });
      expect(numeros(primera)).toEqual([pedidosCliente[2].numero, pedidosCliente[1].numero]);
      expect(numeros(segunda)).toEqual([pedidosCliente[0].numero]);
      expect(tercera.pedidos).toEqual([]);
    });
  });

  describe('detalle', function () {
    it('muestra líneas, nota, total, factura nula y fecha de entrega nula', async function () {
      const respuesta = await consultar(
        tokenCliente,
        `${RUTA_MIS_PEDIDOS}/${pedidosCliente[0].numero}`,
      ).expect(200);

      expect(respuesta.body as DetallePedidoCliente).toEqual({
        ...pedidosCliente[0],
        factura: null,
        planCuotas: null,
        fechaEntrega: null,
        version: expect.any(String) as string,
        cancelacion: null,
      });
      expect((respuesta.body as DetallePedidoCliente).lineas[0]).toEqual({
        varianteId: variantes['P-001'],
        codigo: 'P-001',
        nombre: 'Escoba plástica',
        variante: null,
        cantidad: 2,
        precioUnitario: 9900,
        subtotal: 19800,
      });
    });

    it('un pedido ajeno responde 404 con el mismo cuerpo que uno inexistente', async function () {
      const ajeno = await consultar(
        tokenCliente,
        `${RUTA_MIS_PEDIDOS}/${pedidoSegundoCliente.numero}`,
      ).expect(404);
      const inexistente = await consultar(tokenCliente, `${RUTA_MIS_PEDIDOS}/999999`).expect(404);

      expect(ajeno.body).toEqual(inexistente.body);
      expect(ajeno.body).toEqual({
        statusCode: 404,
        message: 'El pedido no existe',
        error: 'Not Found',
      });
    });

    it('conserva el precio copiado aunque después cambie el precio vigente', async function () {
      const variante = await prisma.variante.findUniqueOrThrow({
        where: { id: variantes['P-001'] },
        include: { producto: { include: { precios: true } } },
      });
      const nuevo = await prisma.precio.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: variante.productoId,
          precio: 12345,
          vigenteDesde: new Date(Date.now() - 1000),
          usuarioId: variante.producto.precios[0].usuarioId,
        },
      });
      idsPrecios.push(nuevo.id);

      expect(await precioDe(variantes['P-001'])).toBe(12345);
      const respuesta = await consultar(
        tokenCliente,
        `${RUTA_MIS_PEDIDOS}/${pedidosCliente[0].numero}`,
      ).expect(200);
      const detalle = respuesta.body as DetallePedidoCliente;
      expect(detalle.lineas[0]).toMatchObject({ precioUnitario: 9900, subtotal: 19800 });
      expect(detalle.total).toBe(pedidosCliente[0].total);
    });
  });

  it('ni el listado ni el detalle exponen costos ni quién creó el pedido', async function () {
    const listado = await listar(tokenCliente);
    const detalle = await consultar(
      tokenCliente,
      `${RUTA_MIS_PEDIDOS}/${pedidosCliente[2].numero}`,
    ).expect(200);

    for (const cuerpo of [listado, detalle.body as unknown]) {
      expect(clavesConCosto(cuerpo)).toEqual([]);
      expect(buscarClaves(cuerpo, PATRON_CREADOR)).toEqual([]);
    }
  });

  describe('acceso y validación', function () {
    it.each([
      [
        'encargada',
        function () {
          return tokenEncargada;
        },
      ],
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
    ])('%s recibe 403 en el listado y el detalle', async function (_rol, token) {
      await consultar(token(), RUTA_MIS_PEDIDOS).expect(403);
      await consultar(token(), `${RUTA_MIS_PEDIDOS}/${pedidosCliente[0].numero}`).expect(403);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA_MIS_PEDIDOS).expect(401);
      await request(app.getHttpServer())
        .get(`${RUTA_MIS_PEDIDOS}/${pedidosCliente[0].numero}`)
        .expect(401);
    });

    it.each([
      ['?porPagina=51', 'El tamaño de página debe ser un número entero entre 1 y 50'],
      ['?pagina=0', 'La página debe ser un número entero mayor o igual a 1'],
      [
        '?estado=perdido',
        'El estado debe ser pendiente, facturado, empacado, en_reparto, entregado o cancelado',
      ],
      ['/abc', 'El número de pedido debe ser un número entero'],
    ])('%s responde 400', async function (sufijo, mensaje) {
      const respuesta = await consultar(tokenCliente, `${RUTA_MIS_PEDIDOS}${sufijo}`).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
    });
  });
});
