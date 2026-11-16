import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoDevolucion,
  EstadoPedido,
  PedidoParaDevolucion,
  Permiso,
  RespuestaInicioSesion,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-buscar-pedido-1';
const PREFIJO_TELEFONO = '3990014';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_NO_ENTREGADO = 'Solo se pueden registrar devoluciones de pedidos entregados';
const VENDIDAS_SIMPLE = 4;
const VENDIDAS_AZUL = 3;
const COSTO_SIMPLE = '5432.10';
const COSTO_AZUL = '14321.09';

interface Escenario {
  pedidoId: number;
  numero: number;
  detalleSimple: number;
  detalleAzul: number;
}

describe('Buscar pedido para devolución (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let varianteSimple: number;
  let varianteAzul: number;
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function buscar(numero: number | string, token = tokenEncargada) {
    return request(app.getHttpServer())
      .get(`/api/ventas/devoluciones/pedidos/${numero}`)
      .set('Authorization', `Bearer ${token}`);
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  async function crearEscenario(estado: EstadoPedido = 'entregado'): Promise<Escenario> {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado,
        total: VENDIDAS_SIMPLE * 9900 + VENDIDAS_AZUL * 22000,
        fechaEntrega: estado === 'entregado' ? new Date('2026-11-10T15:00:00.000Z') : null,
        detalles: {
          create: [
            {
              varianteId: varianteSimple,
              cantidad: VENDIDAS_SIMPLE,
              precioUnitario: 9900,
              costoUnitario: COSTO_SIMPLE,
            },
            {
              varianteId: varianteAzul,
              cantidad: VENDIDAS_AZUL,
              precioUnitario: 22000,
              costoUnitario: COSTO_AZUL,
            },
          ],
        },
      },
      include: { detalles: true },
    });
    pedidos.add(pedido.id);
    function detalle(varianteId: number) {
      return (
        pedido.detalles.find(function (actual) {
          return actual.varianteId === varianteId;
        }) as { id: number }
      ).id;
    }
    return {
      pedidoId: pedido.id,
      numero: pedido.numero,
      detalleSimple: detalle(varianteSimple),
      detalleAzul: detalle(varianteAzul),
    };
  }

  function crearDevolucion(pedidoDetalleId: number, cantidad: number, estado: EstadoDevolucion) {
    const resuelta = estado !== 'pendiente';
    return prisma.devolucion.create({
      data: {
        pedidoDetalleId,
        cantidad,
        motivo: 'Llegó dañado',
        estado,
        resueltoPorId: resuelta ? idEncargada : null,
        fechaResolucion: resuelta ? new Date() : null,
      },
    });
  }

  async function obtener(numero: number, token = tokenEncargada) {
    return (await buscar(numero, token).expect(200)).body as PedidoParaDevolucion;
  }

  function disponibles(pedido: PedidoParaDevolucion) {
    return pedido.lineas.map(function (linea) {
      return [linea.pedidoDetalleId, linea.cantidadVendida, linea.cantidadDisponible];
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Buscar pedido e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function limpiarUsuarios() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.usuarioPermiso.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = app.get(PrismaService);
    await limpiarUsuarios();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } }))
      .id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    varianteSimple = (
      await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo: 'P-001' } },
        orderBy: { id: 'asc' },
      })
    ).id;
    varianteAzul = (
      await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo: 'P-007' }, nombre: 'Azul' },
      })
    ).id;
  });

  afterEach(async function () {
    const ids = [...pedidos];
    const devolucion = { pedidoDetalle: { pedidoId: { in: ids } } };
    await prisma.devolucionFoto.deleteMany({ where: { devolucion } });
    await prisma.devolucion.deleteMany({ where: devolucion });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('respuesta mínima', function () {
    it('devuelve número, fechas, cliente y líneas con lo vendido y lo disponible', async function () {
      const escenario = await crearEscenario();
      const fila = await prisma.pedido.findUniqueOrThrow({ where: { id: escenario.pedidoId } });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const azul = await prisma.variante.findUniqueOrThrow({ where: { id: varianteAzul } });

      await expect(obtener(escenario.numero)).resolves.toEqual({
        numero: escenario.numero,
        fecha: fila.creadoEn.toISOString(),
        fechaEntrega: '2026-11-10T15:00:00.000Z',
        cliente: { id: idCliente, nombre: cliente.nombre },
        lineas: [
          {
            pedidoDetalleId: escenario.detalleSimple,
            varianteId: varianteSimple,
            codigo: 'P-001',
            nombre: expect.any(String) as string,
            variante: null,
            codigoVariante: null,
            cantidadVendida: VENDIDAS_SIMPLE,
            cantidadDisponible: VENDIDAS_SIMPLE,
          },
          {
            pedidoDetalleId: escenario.detalleAzul,
            varianteId: varianteAzul,
            codigo: 'P-007',
            nombre: 'Toalla de baño',
            variante: 'Azul',
            codigoVariante: azul.codigo,
            cantidadVendida: VENDIDAS_AZUL,
            cantidadDisponible: VENDIDAS_AZUL,
          },
        ],
      });
    });

    it('no expone costos, precios, contacto ni datos internos del pedido', async function () {
      const escenario = await crearEscenario();
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });

      const respuesta = await buscar(escenario.numero).expect(200);

      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /precio|total|subtotal|telefono|direccion|creadoPor|estado|nota|version|factura|clave/i,
        ),
      ).toEqual([]);
      expect(Object.keys(respuesta.body as object).sort()).toEqual([
        'cliente',
        'fecha',
        'fechaEntrega',
        'lineas',
        'numero',
      ]);
      expect(respuesta.text).not.toContain(COSTO_SIMPLE);
      expect(respuesta.text).not.toContain(COSTO_AZUL);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
    });

    it('es de solo lectura', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleSimple, 1, 'pendiente');
      const antes = {
        pedido: await prisma.pedido.findUniqueOrThrow({
          where: { id: escenario.pedidoId },
          include: { detalles: { include: { devoluciones: true } } },
        }),
        movimientos: await prisma.movimientoInventario.count(),
      };

      await buscar(escenario.numero).expect(200);

      expect(
        await prisma.pedido.findUniqueOrThrow({
          where: { id: escenario.pedidoId },
          include: { detalles: { include: { devoluciones: true } } },
        }),
      ).toEqual(antes.pedido);
      expect(await prisma.movimientoInventario.count()).toBe(antes.movimientos);
      await request(app.getHttpServer())
        .post(`/api/ventas/devoluciones/pedidos/${escenario.numero}`)
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .send({})
        .expect(404);
    });
  });

  describe('cálculo de cantidades', function () {
    it('descuenta las pendientes y aprobadas, pero no las rechazadas', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleSimple, 1, 'pendiente');
      await crearDevolucion(escenario.detalleSimple, 2, 'aprobada');
      await crearDevolucion(escenario.detalleSimple, 3, 'rechazada');
      await crearDevolucion(escenario.detalleAzul, 3, 'rechazada');

      expect(disponibles(await obtener(escenario.numero))).toEqual([
        [escenario.detalleSimple, VENDIDAS_SIMPLE, 1],
        [escenario.detalleAzul, VENDIDAS_AZUL, VENDIDAS_AZUL],
      ]);
    });

    it('una línea ya comprometida por completo queda en cero', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleAzul, 2, 'pendiente');
      await crearDevolucion(escenario.detalleAzul, 1, 'aprobada');

      expect(disponibles(await obtener(escenario.numero))).toEqual([
        [escenario.detalleSimple, VENDIDAS_SIMPLE, VENDIDAS_SIMPLE],
        [escenario.detalleAzul, VENDIDAS_AZUL, 0],
      ]);
    });

    it('no mezcla devoluciones de otros pedidos', async function () {
      const escenario = await crearEscenario();
      const otro = await crearEscenario();
      await crearDevolucion(otro.detalleSimple, 4, 'pendiente');

      expect(disponibles(await obtener(escenario.numero))).toEqual([
        [escenario.detalleSimple, VENDIDAS_SIMPLE, VENDIDAS_SIMPLE],
        [escenario.detalleAzul, VENDIDAS_AZUL, VENDIDAS_AZUL],
      ]);
    });

    it('coincide con el límite del registro: lo disponible se registra y una unidad más no', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleSimple, 1, 'aprobada');
      const [simple] = (await obtener(escenario.numero)).lineas;

      const registrar = function (cantidad: number) {
        return request(app.getHttpServer())
          .post(`/api/ventas/pedidos/${escenario.numero}/devoluciones`)
          .set('Authorization', `Bearer ${tokenEncargada}`)
          .send({ pedidoDetalleId: simple.pedidoDetalleId, cantidad, motivo: 'Llegó dañado' });
      };
      await registrar(simple.cantidadDisponible + 1).expect(409);
      await registrar(simple.cantidadDisponible).expect(201);

      expect(disponibles(await obtener(escenario.numero))[0]).toEqual([
        escenario.detalleSimple,
        VENDIDAS_SIMPLE,
        0,
      ]);
    });
  });

  describe('estado del pedido', function () {
    it.each(['pendiente', 'facturado', 'empacado', 'en_reparto', 'cancelado'] as const)(
      'un pedido %s responde 409',
      async function (estado) {
        const escenario = await crearEscenario(estado);

        const respuesta = await buscar(escenario.numero).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_ENTREGADO);
        expect(respuesta.text).not.toContain('pedidoDetalleId');
      },
    );

    it.each([99999999, 2147483648])(
      'el pedido inexistente %s responde 404',
      async function (numero) {
        const respuesta = await buscar(numero).expect(404);

        expect(mensaje(respuesta)).toBe('El pedido no existe');
      },
    );

    it.each(['abc', '1.5', '2e3'])('el número %s responde 400', async function (numero) {
      await buscar(numero).expect(400);
    });
  });

  describe('permisos', function () {
    it('la encargada y el desarrollador acceden', async function () {
      const escenario = await crearEscenario();
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await obtener(escenario.numero, tokenEncargada);
      await obtener(escenario.numero, desarrollador.token);
    });

    it.each([
      [
        'dueño',
        function () {
          return tokenDueno;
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
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s sin devoluciones.gestionar recibe 403', async function (_rol, token) {
      const escenario = await crearEscenario();

      const respuesta = await buscar(escenario.numero, token()).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('pedidoDetalleId');
    });

    it('sin sesión responde 401', async function () {
      const escenario = await crearEscenario();

      await request(app.getHttpServer())
        .get(`/api/ventas/devoluciones/pedidos/${escenario.numero}`)
        .expect(401);
    });

    it('basta devoluciones.gestionar aunque no tenga ningún permiso de pedidos', async function () {
      const escenario = await crearEscenario();
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const distribuidor = await crearUsuarioPrueba('003', 'distribuidor');
      await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(distribuidor.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(distribuidor.id, 'pedidos.ver_propios', 'quitado');

      await obtener(escenario.numero, empacador.token);
      await obtener(escenario.numero, distribuidor.token);
    });

    it('tener permisos de pedidos sin devoluciones.gestionar no basta', async function () {
      const escenario = await crearEscenario();
      const encargada = await crearUsuarioPrueba('004', 'encargada');
      await obtener(escenario.numero, encargada.token);

      await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

      await buscar(escenario.numero, encargada.token).expect(403);
    });
  });
});
