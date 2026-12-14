import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  DetallePedidoCliente,
  DetallePedidoEmpleado,
  ErrorStockInsuficiente,
  ErrorVersionPedido,
  LineaSolicitudPedido,
  PedidoCliente,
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
const TELEFONO_OTRO_CLIENTE = '3059880030';
const CODIGOS = ['P-001', 'P-002', 'P-003', 'P-005', 'P-006'];
const MENSAJE_VERSION =
  'El pedido cambió mientras lo editabas. Recárgalo para ver la versión actual.';

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
}

describe('Editar y cancelar pedidos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenCliente: string;
  let tokenOtroCliente: string;
  let tokenEncargada: string;
  let tokenDistribuidor: string;
  let tokenEmpacador: string;
  let idUsuarioCliente: number;
  let idEncargada: number;
  let idEsquina: number;
  const variantes: Record<string, number> = {};
  const respaldo: EstadoVariante[] = [];
  const idsPedidos = new Set<number>();
  const idsPrecios: number[] = [];
  const respuestas: unknown[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function llamar(
    metodo: 'get' | 'post' | 'put',
    token: string,
    ruta: string,
    cuerpo?: object,
  ) {
    const peticion = request(app.getHttpServer())
      [metodo](`/api/ventas${ruta}`)
      .set('Authorization', `Bearer ${token}`);
    const respuesta = cuerpo ? await peticion.send(cuerpo) : await peticion;
    respuestas.push(respuesta.body);
    return respuesta;
  }

  async function linea(codigo: string, cantidad: number): Promise<LineaSolicitudPedido> {
    const varianteId = variantes[codigo];
    const respuesta = await request(app.getHttpServer())
      .get(`/api/catalogo/variantes?ids=${varianteId}`)
      .expect(200);
    return {
      varianteId,
      cantidad,
      precioEsperado: (respuesta.body as VarianteCarrito[])[0].precio,
    };
  }

  async function pedidoDelCliente(token: string, lineas: LineaSolicitudPedido[]) {
    const respuesta = await llamar('post', token, '/pedidos', {
      lineas,
      claveIdempotencia: randomUUID(),
    });
    expect(respuesta.status).toBe(201);
    const pedido = respuesta.body as PedidoCliente;
    idsPedidos.add(pedido.id);
    return detalleCliente(token, pedido.numero);
  }

  async function pedidoDeEmpleado(
    token: string,
    clienteId: number,
    lineas: LineaSolicitudPedido[],
  ) {
    const respuesta = await llamar('post', token, '/pedidos/por-cliente', {
      clienteId,
      lineas,
      claveIdempotencia: randomUUID(),
    });
    expect(respuesta.status).toBe(201);
    const pedido = respuesta.body as PedidoCliente;
    idsPedidos.add(pedido.id);
    return detalleEmpleado(token, pedido.numero);
  }

  async function detalleCliente(token: string, numero: number) {
    const respuesta = await llamar('get', token, `/mis-pedidos/${numero}`);
    expect(respuesta.status).toBe(200);
    return respuesta.body as DetallePedidoCliente;
  }

  async function detalleEmpleado(token: string, numero: number) {
    const respuesta = await llamar('get', token, `/pedidos/${numero}`);
    expect(respuesta.status).toBe(200);
    return respuesta.body as DetallePedidoEmpleado;
  }

  async function reservado(codigo: string): Promise<number> {
    return (await prisma.variante.findUniqueOrThrow({ where: { id: variantes[codigo] } }))
      .stockReservado;
  }

  async function stockActual(codigo: string): Promise<number> {
    return (await prisma.variante.findUniqueOrThrow({ where: { id: variantes[codigo] } }))
      .stockActual;
  }

  async function fijarStock(codigo: string, stock: number) {
    await prisma.variante.update({
      where: { id: variantes[codigo] },
      data: { stockActual: stock, stockReservado: 0 },
    });
  }

  async function programarPrecio(codigo: string, precio: number) {
    const variante = await prisma.variante.findUniqueOrThrow({
      where: { id: variantes[codigo] },
      include: { producto: { include: { precios: true } } },
    });
    const nuevo = await prisma.precio.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        productoId: variante.productoId,
        precio,
        vigenteDesde: new Date(Date.now() - 1000),
        usuarioId: idEncargada,
      },
    });
    idsPrecios.push(nuevo.id);
  }

  function cantidades(pedido: PedidoCliente): Record<number, number> {
    const resultado: Record<number, number> = {};
    for (const fila of pedido.lineas) {
      resultado[fila.varianteId] = fila.cantidad;
    }
    return resultado;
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
    idUsuarioCliente = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000004') })
    ).id;
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idEsquina = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    const registro = await request(app.getHttpServer())
      .post('/api/seguridad/registro')
      .send({
        nombre: 'Otro cliente edición E2E',
        telefono: TELEFONO_OTRO_CLIENTE,
        direccion: 'Calle 4 # 4-04',
        contrasena: CONTRASENA_SEMILLA,
      })
      .expect(201);
    tokenOtroCliente = (registro.body as RespuestaInicioSesion).tokenAcceso;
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
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    await prisma.precio.deleteMany({ where: { id: { in: idsPrecios } } });
    idsPrecios.length = 0;
    for (const guardado of respaldo) {
      await prisma.variante.update({
        where: { id: guardado.id },
        data: { stockActual: guardado.stockActual, stockReservado: guardado.stockReservado },
      });
    }
  });

  afterAll(async function () {
    await prisma.cliente.deleteMany({ where: { telefono: TELEFONO_OTRO_CLIENTE } });
    await prisma.usuario.deleteMany({ where: { telefono: TELEFONO_OTRO_CLIENTE } });
    await app.close();
  });

  describe('editar', function () {
    it('sube, baja, quita y agrega líneas; el reservado queda igual a la suma del pedido', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [
        await linea('P-001', 2),
        await linea('P-003', 1),
        await linea('P-005', 3),
      ]);
      const actualAntes = await stockActual('P-001');
      const movimientosAntes = await prisma.movimientoInventario.count();

      const respuesta = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
        lineas: [await linea('P-001', 5), await linea('P-005', 1), await linea('P-006', 2)],
        nota: 'Dejar en portería',
        versionEsperada: pedido.version,
      });

      expect(respuesta.status).toBe(200);
      const editado = respuesta.body as DetallePedidoCliente;
      expect(cantidades(editado)).toEqual({
        [variantes['P-001']]: 5,
        [variantes['P-005']]: 1,
        [variantes['P-006']]: 2,
      });
      expect(editado.total).toBe(5 * 9900 + 15000 + 2 * 19900);
      expect(editado.nota).toBe('Dejar en portería');
      expect(editado.version).not.toBe(pedido.version);
      expect(await reservado('P-001')).toBe(5);
      expect(await reservado('P-003')).toBe(0);
      expect(await reservado('P-005')).toBe(1);
      expect(await reservado('P-006')).toBe(2);
      expect(await stockActual('P-001')).toBe(actualAntes);
      expect(await prisma.movimientoInventario.count()).toBe(movimientosAntes);
      const guardado = await prisma.pedido.findUniqueOrThrow({ where: { id: editado.id } });
      expect(guardado.total.toNumber()).toBe(editado.total);
    });

    it('una línea existente conserva su precio copiado y una nueva toma el vigente', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 2)]);
      await programarPrecio('P-001', 12000);
      await programarPrecio('P-005', 16000);

      const respuesta = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
        lineas: [
          { varianteId: variantes['P-001'], cantidad: 3, precioEsperado: 9900 },
          { varianteId: variantes['P-005'], cantidad: 1, precioEsperado: 16000 },
        ],
        versionEsperada: pedido.version,
      });

      expect(respuesta.status).toBe(200);
      const editado = respuesta.body as DetallePedidoCliente;
      expect(
        editado.lineas.map(function (fila) {
          return [fila.varianteId, fila.precioUnitario];
        }),
      ).toEqual([
        [variantes['P-001'], 9900],
        [variantes['P-005'], 16000],
      ]);
      expect(editado.total).toBe(3 * 9900 + 16000);
      const canasta = await prisma.variante.findUniqueOrThrow({
        where: { id: variantes['P-005'] },
      });
      const detalle = await prisma.pedidoDetalle.findFirstOrThrow({
        where: { pedidoId: editado.id, varianteId: variantes['P-005'] },
      });
      expect(detalle.costoUnitario.toString()).toBe(canasta.costoPromedio.toString());
    });

    it('un aumento sin stock responde 409 con solo el aumento y nada cambia', async function () {
      await fijarStock('P-002', 3);
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-002', 2)]);

      const respuesta = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
        lineas: [await linea('P-002', 5)],
        versionEsperada: pedido.version,
      });

      expect(respuesta.status).toBe(409);
      expect(respuesta.body as ErrorStockInsuficiente).toEqual({
        statusCode: 409,
        message: 'Algunos productos no tienen stock suficiente',
        error: 'Conflict',
        lineas: [
          {
            varianteId: variantes['P-002'],
            nombre: 'Trapero de algodón',
            solicitado: 3,
            disponible: 1,
            motivo: 'stock',
          },
        ],
      });
      expect(await reservado('P-002')).toBe(2);
      const actual = await detalleCliente(tokenCliente, pedido.numero);
      expect(actual.version).toBe(pedido.version);
      expect(cantidades(actual)).toEqual({ [variantes['P-002']]: 2 });
    });

    it('dos ediciones simultáneas con la misma versión: una 200 y otra 409; el reintento idéntico 200', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 1)]);
      const cuerpoA = {
        lineas: [await linea('P-001', 3)],
        versionEsperada: pedido.version,
      };
      const cuerpoB = {
        lineas: [await linea('P-001', 4)],
        versionEsperada: pedido.version,
      };

      const [a, b] = await Promise.all([
        llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, cuerpoA),
        llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, cuerpoB),
      ]);

      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const ganadora = a.status === 200 ? a : b;
      const perdedora = a.status === 200 ? b : a;
      const conflicto = perdedora.body as ErrorVersionPedido<DetallePedidoCliente>;
      expect(conflicto.message).toBe(MENSAJE_VERSION);
      expect(conflicto.pedido.version).toBe((ganadora.body as DetallePedidoCliente).version);
      expect(await reservado('P-001')).toBe(
        cantidades(ganadora.body as DetallePedidoCliente)[variantes['P-001']],
      );

      const reintento = await llamar(
        'put',
        tokenCliente,
        `/mis-pedidos/${pedido.numero}`,
        ganadora === a ? cuerpoA : cuerpoB,
      );
      expect(reintento.status).toBe(200);
      expect((reintento.body as DetallePedidoCliente).version).toBe(
        (ganadora.body as DetallePedidoCliente).version,
      );
    });

    it('si otro cliente pide las últimas unidades mientras se edita, el reservado nunca supera el stock', async function () {
      await fijarStock('P-006', 5);
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-006', 1)]);

      const [edicion, ajeno] = await Promise.all([
        llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
          lineas: [await linea('P-006', 4)],
          versionEsperada: pedido.version,
        }),
        llamar('post', tokenOtroCliente, '/pedidos', {
          lineas: [{ varianteId: variantes['P-006'], cantidad: 3, precioEsperado: 19900 }],
          claveIdempotencia: randomUUID(),
        }),
      ]);

      if (ajeno.status === 201) {
        idsPedidos.add((ajeno.body as PedidoCliente).id);
      }
      expect(edicion.status === 200).not.toBe(ajeno.status === 201);
      expect([edicion.status, ajeno.status]).toContain(409);
      const final = await prisma.variante.findUniqueOrThrow({ where: { id: variantes['P-006'] } });
      expect(final.stockReservado).toBeLessThanOrEqual(final.stockActual);
      expect(final.stockReservado).toBe(4);
    });
  });

  describe('cancelar', function () {
    it('el cliente cancela sin motivo: libera la reserva, guarda quién y cuándo, y lo ve como cancelado por él', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [
        await linea('P-001', 2),
        await linea('P-005', 1),
      ]);

      const respuesta = await llamar(
        'post',
        tokenCliente,
        `/mis-pedidos/${pedido.numero}/cancelar`,
        {
          versionEsperada: pedido.version,
        },
      );

      expect(respuesta.status).toBe(200);
      const cancelado = respuesta.body as DetallePedidoCliente;
      expect(cancelado.estado).toBe('cancelado');
      expect(cancelado.cancelacion).toEqual({
        motivo: null,
        fecha: expect.any(String) as string,
        canceladoPor: 'cliente',
      });
      expect(await reservado('P-001')).toBe(0);
      expect(await reservado('P-005')).toBe(0);
      const guardado = await prisma.pedido.findUniqueOrThrow({ where: { id: cancelado.id } });
      expect(guardado).toMatchObject({
        estado: 'cancelado',
        motivoCancelacion: null,
        canceladoPorId: idUsuarioCliente,
      });
      expect(guardado.fechaCancelacion).toBeInstanceOf(Date);
      expect((await detalleCliente(tokenCliente, pedido.numero)).cancelacion?.canceladoPor).toBe(
        'cliente',
      );

      const otraVez = await llamar('post', tokenCliente, `/mis-pedidos/${pedido.numero}/cancelar`, {
        versionEsperada: pedido.version,
      });
      expect(otraVez.status).toBe(200);
      expect((otraVez.body as DetallePedidoCliente).version).toBe(cancelado.version);

      const edicion = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
        lineas: [await linea('P-001', 1)],
        versionEsperada: cancelado.version,
      });
      expect(edicion.status).toBe(409);
      expect(edicion.body).toMatchObject({
        message: 'Este pedido fue cancelado y no se puede modificar',
      });
    });

    it('la encargada cancela con motivo y el cliente lo ve como cancelado por la bodega', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 1)]);

      const respuesta = await llamar('post', tokenEncargada, `/pedidos/${pedido.numero}/cancelar`, {
        motivo: '  Cliente pidió cancelar por teléfono ',
        versionEsperada: pedido.version,
      });

      expect(respuesta.status).toBe(200);
      const cancelado = respuesta.body as DetallePedidoEmpleado;
      expect(cancelado.cancelacion).toEqual({
        motivo: 'Cliente pidió cancelar por teléfono',
        fecha: expect.any(String) as string,
        canceladoPor: { id: idEncargada, nombre: 'Encargada de prueba' },
      });
      expect((await detalleCliente(tokenCliente, pedido.numero)).cancelacion).toEqual({
        motivo: 'Cliente pidió cancelar por teléfono',
        fecha: cancelado.cancelacion?.fecha,
        canceladoPor: 'bodega',
      });
    });

    it.each([
      [undefined, 'El motivo de la cancelación es obligatorio'],
      ['', 'El motivo de la cancelación es obligatorio'],
      ['   ', 'El motivo de la cancelación es obligatorio'],
      ['no', 'El motivo debe tener entre 3 y 300 caracteres'],
    ])('un empleado con motivo %j recibe 400', async function (motivo, mensaje) {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 1)]);

      const respuesta = await llamar('post', tokenEncargada, `/pedidos/${pedido.numero}/cancelar`, {
        motivo,
        versionEsperada: pedido.version,
      });

      expect(respuesta.status).toBe(400);
      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
      expect(await reservado('P-001')).toBe(1);
    });

    it('con otra versión responde 409 con el pedido actual y no libera', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 2)]);

      const respuesta = await llamar(
        'post',
        tokenCliente,
        `/mis-pedidos/${pedido.numero}/cancelar`,
        {
          versionEsperada: '2020-01-01T00:00:00.000Z',
        },
      );

      expect(respuesta.status).toBe(409);
      expect((respuesta.body as ErrorVersionPedido<DetallePedidoCliente>).pedido.version).toBe(
        pedido.version,
      );
      expect(await reservado('P-001')).toBe(2);
    });

    it('un pedido facturado (estado puesto a mano) no se edita ni se cancela', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 1)]);
      await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: 'facturado' } });
      const actual = await detalleCliente(tokenCliente, pedido.numero);

      const cancelacionCliente = await llamar(
        'post',
        tokenCliente,
        `/mis-pedidos/${pedido.numero}/cancelar`,
        { versionEsperada: actual.version },
      );
      const cancelacionEncargada = await llamar(
        'post',
        tokenEncargada,
        `/pedidos/${pedido.numero}/cancelar`,
        { motivo: 'Prueba facturado', versionEsperada: actual.version },
      );
      const edicion = await llamar('put', tokenEncargada, `/pedidos/${pedido.numero}`, {
        lineas: [await linea('P-001', 2)],
        versionEsperada: actual.version,
      });

      for (const respuesta of [cancelacionCliente, cancelacionEncargada]) {
        expect(respuesta.status).toBe(409);
        expect(respuesta.body).toMatchObject({
          message: 'Este pedido ya fue facturado; para cancelarlo hay que anular su factura',
        });
      }
      expect(edicion.status).toBe(409);
      expect(edicion.body).toMatchObject({
        message: 'Este pedido ya fue facturado y no se puede editar',
      });
      expect(await reservado('P-001')).toBe(1);
    });
  });

  describe('permisos', function () {
    it('el distribuidor ve y edita lo que creó, pero no lo que creó la encargada (403); la encargada sí', async function () {
      const delDistribuidor = await pedidoDeEmpleado(tokenDistribuidor, idEsquina, [
        await linea('P-001', 1),
      ]);
      const deLaEncargada = await pedidoDeEmpleado(tokenEncargada, idEsquina, [
        await linea('P-003', 1),
      ]);

      expect(delDistribuidor).toMatchObject({
        cliente: { id: idEsquina, nombre: 'Tienda La Esquina' },
        creadoPor: { nombre: 'Distribuidor de prueba' },
        cancelacion: null,
      });
      expect(typeof delDistribuidor.version).toBe('string');

      const ajenas = [
        await llamar('get', tokenDistribuidor, `/pedidos/${deLaEncargada.numero}`),
        await llamar('put', tokenDistribuidor, `/pedidos/${deLaEncargada.numero}`, {
          lineas: [await linea('P-003', 2)],
          versionEsperada: deLaEncargada.version,
        }),
        await llamar('post', tokenDistribuidor, `/pedidos/${deLaEncargada.numero}/cancelar`, {
          motivo: 'No me corresponde',
          versionEsperada: deLaEncargada.version,
        }),
      ];
      for (const respuesta of ajenas) {
        expect(respuesta.status).toBe(403);
        expect(respuesta.body).toMatchObject({
          message: 'Solo puedes modificar los pedidos que creaste',
        });
      }

      const propia = await llamar('put', tokenDistribuidor, `/pedidos/${delDistribuidor.numero}`, {
        lineas: [await linea('P-001', 2)],
        versionEsperada: delDistribuidor.version,
      });
      expect(propia.status).toBe(200);
      const editadaPorEncargada = await llamar(
        'put',
        tokenEncargada,
        `/pedidos/${delDistribuidor.numero}`,
        {
          lineas: [await linea('P-001', 3)],
          versionEsperada: (propia.body as DetallePedidoEmpleado).version,
        },
      );
      expect(editadaPorEncargada.status).toBe(200);
      expect(await reservado('P-001')).toBe(3);
    });

    it('otro cliente recibe 404 en el pedido ajeno; el cliente, 404 en un pedido de otro cliente', async function () {
      const delCliente = await pedidoDelCliente(tokenCliente, [await linea('P-001', 1)]);
      const deLaEsquina = await pedidoDeEmpleado(tokenEncargada, idEsquina, [
        await linea('P-003', 1),
      ]);
      const inexistente = await llamar('put', tokenCliente, '/mis-pedidos/999999', {
        lineas: [await linea('P-001', 1)],
        versionEsperada: delCliente.version,
      });

      const respuestasAjenas = [
        await llamar('put', tokenOtroCliente, `/mis-pedidos/${delCliente.numero}`, {
          lineas: [await linea('P-001', 2)],
          versionEsperada: delCliente.version,
        }),
        await llamar('post', tokenOtroCliente, `/mis-pedidos/${delCliente.numero}/cancelar`, {
          versionEsperada: delCliente.version,
        }),
        await llamar('post', tokenCliente, `/mis-pedidos/${deLaEsquina.numero}/cancelar`, {
          versionEsperada: deLaEsquina.version,
        }),
      ];
      for (const respuesta of respuestasAjenas) {
        expect(respuesta.status).toBe(404);
        expect(respuesta.body).toEqual(inexistente.body);
      }
      expect(await reservado('P-001')).toBe(1);
      expect(await reservado('P-003')).toBe(1);
    });

    it('las rutas de empleados rechazan al cliente y al empacador, y las del cliente a los empleados', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 1)]);
      const cuerpo = { lineas: [await linea('P-001', 1)], versionEsperada: pedido.version };

      for (const token of [tokenCliente, tokenEmpacador]) {
        expect((await llamar('get', token, `/pedidos/${pedido.numero}`)).status).toBe(403);
        expect((await llamar('put', token, `/pedidos/${pedido.numero}`, cuerpo)).status).toBe(403);
        expect(
          (
            await llamar('post', token, `/pedidos/${pedido.numero}/cancelar`, {
              motivo: 'Intento',
              versionEsperada: pedido.version,
            })
          ).status,
        ).toBe(403);
      }
      for (const token of [tokenEncargada, tokenDistribuidor, tokenEmpacador]) {
        expect((await llamar('put', token, `/mis-pedidos/${pedido.numero}`, cuerpo)).status).toBe(
          403,
        );
      }
      await request(app.getHttpServer())
        .put(`/api/ventas/mis-pedidos/${pedido.numero}`)
        .send(cuerpo)
        .expect(401);
    });

    it('valida el formato: versión obligatoria e ISO, líneas repetidas', async function () {
      const pedido = await pedidoDelCliente(tokenCliente, [await linea('P-001', 1)]);
      const escoba = await linea('P-001', 1);

      const sinVersion = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
        lineas: [escoba],
      });
      const versionInvalida = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
        lineas: [escoba],
        versionEsperada: 'ayer',
      });
      const repetidas = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
        lineas: [escoba, escoba],
        versionEsperada: pedido.version,
      });

      expect((sinVersion.body as { message: string[] }).message).toEqual([
        'La versión esperada del pedido es obligatoria',
      ]);
      expect((versionInvalida.body as { message: string[] }).message).toEqual([
        'La versión esperada debe ser una fecha ISO 8601',
      ]);
      expect(repetidas.status).toBe(400);
    });
  });

  describe('identificador de línea', function () {
    it('el detalle del personal trae el id de cada línea y el del cliente no lo expone', async function () {
      const creado = await pedidoDelCliente(tokenCliente, [
        await linea('P-001', 2),
        await linea('P-003', 1),
      ]);
      const filas = await prisma.pedidoDetalle.findMany({
        where: { pedido: { numero: creado.numero } },
        select: { id: true, varianteId: true },
      });
      const idPorVariante = new Map(
        filas.map(function (fila) {
          return [fila.varianteId, fila.id] as const;
        }),
      );

      const empleado = await detalleEmpleado(tokenEncargada, creado.numero);
      const cliente = await detalleCliente(tokenCliente, creado.numero);

      expect(empleado.lineas).toHaveLength(2);
      for (const lineaEmpleado of empleado.lineas) {
        expect(lineaEmpleado.pedidoDetalleId).toBe(idPorVariante.get(lineaEmpleado.varianteId));
      }
      expect(
        new Set(
          empleado.lineas.map(function (actual) {
            return actual.pedidoDetalleId;
          }),
        ).size,
      ).toBe(2);
      for (const respuesta of [creado, cliente]) {
        expect(respuesta.lineas).toHaveLength(2);
        for (const lineaCliente of respuesta.lineas) {
          expect(lineaCliente).not.toHaveProperty('pedidoDetalleId');
        }
      }
    });
  });

  it('ninguna respuesta incluye claves de costo', function () {
    expect(respuestas.length).toBeGreaterThan(40);
    for (const cuerpo of respuestas) {
      expect(clavesConCosto(cuerpo)).toEqual([]);
    }
  });
});
