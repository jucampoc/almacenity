import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoDevolucion,
  EstadoFactura,
  EstadoPedido,
  Permiso,
  ReporteUtilidad,
  RespuestaInicioSesion,
  UtilidadDelDia,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { buscarClaves } from './detector-claves';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-utilidad-1';
const PREFIJO_TELEFONO = '3990029';
const RUTA = '/api/reportes/utilidad';
const RANGO = '?desde=2042-03-01&hasta=2042-03-31';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_RANGO_INVERTIDO = 'La fecha desde no puede ser posterior a la fecha hasta';

interface Linea {
  cantidad: number;
  precio: string | number;
  costo: string | number;
}

interface DatosEntrega {
  fechaEntrega: string | null;
  lineas: Linea[];
  estadoPedido?: EstadoPedido;
  estadoFactura?: EstadoFactura | null;
  fechaFactura?: string;
}

interface DatosDevolucion {
  estado: EstadoDevolucion;
  monto: string | number;
  fecha: string | null;
  cantidad?: number;
}

const CAMPOS_DIA = [
  'ventasBrutas',
  'creditosAprobados',
  'ventasNetas',
  'costoVendido',
  'utilidadBruta',
] as const;

describe('Reporte de utilidad bruta (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let variantes: number[];
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(token: string, consulta = '') {
    return request(app.getHttpServer())
      .get(`${RUTA}${consulta}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function reporte(desde: string, hasta: string, token = tokenDueno) {
    return (await consultar(token, `?desde=${desde}&hasta=${hasta}`).expect(200))
      .body as ReporteUtilidad;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Utilidad e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, telefono, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function reingresar(usuario: { telefono: string }) {
    return entrar(usuario.telefono, CONTRASENA_PRUEBA);
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearEntrega(datos: DatosEntrega) {
    const estadoPedido = datos.estadoPedido ?? 'entregado';
    const total = datos.lineas.reduce(function (suma, linea) {
      return suma + linea.cantidad * Number(linea.precio);
    }, 0);
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: estadoPedido,
        total: total.toFixed(2),
        fechaEntrega: datos.fechaEntrega ? new Date(datos.fechaEntrega) : null,
        detalles: {
          create: datos.lineas.map(function (linea, indice) {
            return {
              varianteId: variantes[indice],
              cantidad: linea.cantidad,
              precioUnitario: linea.precio,
              costoUnitario: linea.costo,
            };
          }),
        },
      },
      include: { detalles: { orderBy: { id: 'asc' } } },
    });
    pedidos.add(pedido.id);
    if (datos.estadoFactura !== null) {
      const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
      await prisma.factura.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: (maximo._max.numero ?? 0) + 1,
          pedidoId: pedido.id,
          fecha: new Date(datos.fechaFactura ?? datos.fechaEntrega ?? '2042-01-01T15:00:00.000Z'),
          formaPago: 'contado',
          total: total.toFixed(2),
          saldo: total.toFixed(2),
          estado: datos.estadoFactura ?? 'pendiente',
        },
      });
    }
    return pedido.detalles.map(function (detalle) {
      return detalle.id;
    });
  }

  function crearDevolucion(pedidoDetalleId: number, datos: DatosDevolucion) {
    return prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId,
        cantidad: datos.cantidad ?? 1,
        motivo: 'Llegó dañado',
        estado: datos.estado,
        montoCredito: datos.monto,
        resueltoPorId: datos.fecha ? idEncargada : null,
        fechaResolucion: datos.fecha ? new Date(datos.fecha) : null,
      },
    });
  }

  async function limpiar() {
    const ids = [...pedidos];
    await prisma.devolucion.deleteMany({ where: { pedidoDetalle: { pedidoId: { in: ids } } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  function vacio(desde: string, hasta: string): ReporteUtilidad {
    return {
      desde,
      hasta,
      ventasBrutas: 0,
      creditosAprobados: 0,
      ventasNetas: 0,
      costoVendido: 0,
      utilidadBruta: 0,
      margen: null,
      lineasSinCosto: 0,
      dias: [],
    };
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    variantes = (await prisma.variante.findMany({ orderBy: { id: 'asc' }, take: 3 })).map(
      function (variante) {
        return variante.id;
      },
    );
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño, con reportes.ver y costos.ver, accede y el desarrollador recibe 403 (D156)', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await consultar(tokenDueno, RANGO).expect(200);
      await consultar(desarrollador.token, RANGO).expect(403);
    });

    it('un dueño sin costos.ver recibe 403 aunque tenga reportes.ver', async function () {
      const dueno = await crearUsuarioPrueba('002', 'dueno');
      await consultar(dueno.token, RANGO).expect(200);

      await ajustarPermiso(dueno.id, 'costos.ver', 'quitado');

      const respuesta = await consultar(await reingresar(dueno), RANGO).expect(403);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('un dueño sin reportes.ver recibe 403 aunque tenga costos.ver', async function () {
      const dueno = await crearUsuarioPrueba('003', 'dueno');

      await ajustarPermiso(dueno.id, 'reportes.ver', 'quitado');

      await consultar(await reingresar(dueno), RANGO).expect(403);
    });

    it('la encargada tiene costos.ver pero no reportes.ver: 403 hasta que se le concede', async function () {
      const encargada = await crearUsuarioPrueba('004', 'encargada');
      await consultar(tokenEncargada, RANGO).expect(403);
      await consultar(encargada.token, RANGO).expect(403);

      await ajustarPermiso(encargada.id, 'reportes.ver', 'concedido');

      await consultar(encargada.token, RANGO).expect(200);
    });

    it('un empacador con reportes.ver concedido pero sin costos.ver recibe 403', async function () {
      const empacador = await crearUsuarioPrueba('005', 'empacador');
      await ajustarPermiso(empacador.id, 'reportes.ver', 'concedido');

      await consultar(empacador.token, RANGO).expect(403);

      await ajustarPermiso(empacador.id, 'costos.ver', 'concedido');

      await consultar(empacador.token, RANGO).expect(200);
    });

    it.each([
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
    ])('el %s recibe 403', async function (_rol, token) {
      await consultar(token(), RANGO).expect(403);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(`${RUTA}${RANGO}`).expect(401);
    });

    it('sin costos.ver responde 403 antes de validar las fechas', async function () {
      const dueno = await crearUsuarioPrueba('006', 'dueno');
      await ajustarPermiso(dueno.id, 'costos.ver', 'quitado');

      const respuesta = await consultar(await reingresar(dueno), '?desde=mal').expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('el reporte de ventas sigue accesible para un dueño sin costos.ver', async function () {
      const dueno = await crearUsuarioPrueba('007', 'dueno');
      await ajustarPermiso(dueno.id, 'costos.ver', 'quitado');
      const token = await reingresar(dueno);

      await request(app.getHttpServer())
        .get(`/api/reportes/ventas${RANGO}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });
  });

  describe('límites de fecha por entrega en hora de Bogotá', function () {
    it('incluye ambos extremos completos y excluye lo anterior y lo posterior', async function () {
      const linea = { cantidad: 1, costo: 1 };
      await crearEntrega({
        fechaEntrega: '2042-03-10T04:59:59.999Z',
        lineas: [{ ...linea, precio: 1000 }],
      });
      await crearEntrega({
        fechaEntrega: '2042-03-10T05:00:00.000Z',
        lineas: [{ ...linea, precio: 10 }],
      });
      await crearEntrega({
        fechaEntrega: '2042-03-13T04:59:59.999Z',
        lineas: [{ ...linea, precio: 20 }],
      });
      await crearEntrega({
        fechaEntrega: '2042-03-13T05:00:00.000Z',
        lineas: [{ ...linea, precio: 3000 }],
      });

      const resultado = await reporte('2042-03-10', '2042-03-12');

      expect(resultado.ventasBrutas).toBe(30);
      expect(resultado.costoVendido).toBe(2);
      expect(
        resultado.dias.map(function (dia) {
          return [dia.fecha, dia.ventasBrutas];
        }),
      ).toEqual([
        ['2042-03-10', 10],
        ['2042-03-12', 20],
      ]);
    });

    it('usa la fecha de entrega y no la de factura', async function () {
      await crearEntrega({
        fechaEntrega: '2042-03-15T15:00:00.000Z',
        fechaFactura: '2042-02-20T15:00:00.000Z',
        lineas: [{ cantidad: 2, precio: 500, costo: 300 }],
      });
      await crearEntrega({
        fechaEntrega: '2042-04-02T15:00:00.000Z',
        fechaFactura: '2042-03-20T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 9000, costo: 1 }],
      });

      const resultado = await reporte('2042-03-01', '2042-03-31');

      expect(resultado).toMatchObject({ ventasBrutas: 1000, costoVendido: 600 });
      expect(resultado.dias).toEqual([
        {
          fecha: '2042-03-15',
          ventasBrutas: 1000,
          creditosAprobados: 0,
          ventasNetas: 1000,
          costoVendido: 600,
          utilidadBruta: 400,
        },
      ]);
    });

    it('agrupa por día de Bogotá y no por día UTC', async function () {
      await crearEntrega({
        fechaEntrega: '2042-03-11T03:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 5, costo: 1 }],
      });

      expect((await reporte('2042-03-10', '2042-03-11')).dias[0].fecha).toBe('2042-03-10');
    });

    it('agrupa los créditos por día de resolución en Bogotá', async function () {
      const [detalle] = await crearEntrega({
        fechaEntrega: '2042-03-01T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 50, costo: 10 }],
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: 50,
        fecha: '2042-03-11T03:00:00.000Z',
      });

      const resultado = await reporte('2042-03-10', '2042-03-11');

      expect(resultado.dias).toEqual([
        {
          fecha: '2042-03-10',
          ventasBrutas: 0,
          creditosAprobados: 50,
          ventasNetas: -50,
          costoVendido: 0,
          utilidadBruta: -50,
        },
      ]);
    });
  });

  describe('pedidos no entregados y anulaciones', function () {
    it.each(['facturado', 'empacado', 'en_reparto', 'cancelado'] as const)(
      'excluye un pedido %s aunque tenga fecha de entrega en el período',
      async function (estadoPedido) {
        const [detalle] = await crearEntrega({
          estadoPedido,
          estadoFactura: estadoPedido === 'cancelado' ? 'anulada' : 'pendiente',
          fechaEntrega: '2042-03-05T15:00:00.000Z',
          lineas: [{ cantidad: 1, precio: 800, costo: 0 }],
        });
        await crearDevolucion(detalle, {
          estado: 'aprobada',
          monto: 800,
          fecha: '2042-03-06T15:00:00.000Z',
        });

        expect(await reporte('2042-03-01', '2042-03-31')).toEqual(
          vacio('2042-03-01', '2042-03-31'),
        );
      },
    );

    it('excluye un pedido entregado con factura anulada y sus devoluciones', async function () {
      const [detalle] = await crearEntrega({
        estadoFactura: 'anulada',
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 800, costo: 0 }],
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: 800,
        fecha: '2042-03-06T15:00:00.000Z',
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toEqual(vacio('2042-03-01', '2042-03-31'));
    });

    it('excluye un pedido entregado sin factura', async function () {
      await crearEntrega({
        estadoFactura: null,
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 800, costo: 100 }],
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toEqual(vacio('2042-03-01', '2042-03-31'));
    });

    it('incluye facturas pendientes y pagadas de pedidos entregados', async function () {
      await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 100, costo: 40 }],
      });
      await crearEntrega({
        estadoFactura: 'pagada',
        fechaEntrega: '2042-03-05T16:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 200, costo: 50 }],
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toMatchObject({
        ventasBrutas: 300,
        costoVendido: 90,
        utilidadBruta: 210,
      });
    });
  });

  describe('devoluciones', function () {
    it('resta solo los créditos aprobados, según su fecha de resolución, sin revertir el costo', async function () {
      const [detalle] = await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 5, precio: 1000, costo: 600 }],
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: 2000,
        cantidad: 2,
        fecha: '2042-03-20T15:00:00.000Z',
      });
      await crearDevolucion(detalle, { estado: 'pendiente', monto: 0, fecha: null });
      await crearDevolucion(detalle, {
        estado: 'rechazada',
        monto: 0,
        fecha: '2042-03-21T15:00:00.000Z',
      });

      const resultado = await reporte('2042-03-01', '2042-03-31');

      expect(resultado).toMatchObject({
        ventasBrutas: 5000,
        creditosAprobados: 2000,
        ventasNetas: 3000,
        costoVendido: 3000,
        utilidadBruta: 0,
        margen: 0,
      });
      expect(resultado.dias).toEqual([
        {
          fecha: '2042-03-05',
          ventasBrutas: 5000,
          creditosAprobados: 0,
          ventasNetas: 5000,
          costoVendido: 3000,
          utilidadBruta: 2000,
        },
        {
          fecha: '2042-03-20',
          ventasBrutas: 0,
          creditosAprobados: 2000,
          ventasNetas: -2000,
          costoVendido: 0,
          utilidadBruta: -2000,
        },
      ]);
    });

    it('un crédito aprobado en el período sobre una venta anterior resta en el período de aprobación', async function () {
      const [detalle] = await crearEntrega({
        fechaEntrega: '2042-02-25T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 700, costo: 300 }],
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: 700,
        fecha: '2042-03-02T15:00:00.000Z',
      });

      const marzo = await reporte('2042-03-01', '2042-03-31');
      const febrero = await reporte('2042-02-01', '2042-02-28');

      expect(marzo).toMatchObject({
        ventasBrutas: 0,
        creditosAprobados: 700,
        ventasNetas: -700,
        costoVendido: 0,
        utilidadBruta: -700,
        margen: null,
      });
      expect(febrero).toMatchObject({
        ventasBrutas: 700,
        creditosAprobados: 0,
        costoVendido: 300,
        utilidadBruta: 400,
      });
    });

    it('un crédito aprobado después del período no afecta al período de la venta', async function () {
      const [detalle] = await crearEntrega({
        fechaEntrega: '2042-03-30T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 700, costo: 300 }],
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: 700,
        fecha: '2042-04-01T05:00:00.000Z',
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: 1,
        fecha: '2042-04-01T04:59:59.999Z',
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toMatchObject({
        creditosAprobados: 1,
        utilidadBruta: 399,
      });
      expect((await reporte('2042-04-01', '2042-04-01')).creditosAprobados).toBe(700);
    });

    it('no agrega el costo de la merma de devoluciones como costo adicional', async function () {
      const [detalle] = await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 1000, costo: 400 }],
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: 1000,
        fecha: '2042-03-06T15:00:00.000Z',
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toMatchObject({
        ventasNetas: 0,
        costoVendido: 400,
        utilidadBruta: -400,
        margen: null,
      });
    });
  });

  describe('decimales y margen', function () {
    it('suma con decimales exactos y redondea el margen a cuatro decimales', async function () {
      await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [
          { cantidad: 3, precio: '0.10', costo: '0.07' },
          { cantidad: 1, precio: '0.20', costo: '0.01' },
        ],
      });
      const [detalle] = await crearEntrega({
        fechaEntrega: '2042-03-06T15:00:00.000Z',
        lineas: [{ cantidad: 7, precio: '1234567.89', costo: '999999.99' }],
      });
      await crearDevolucion(detalle, {
        estado: 'aprobada',
        monto: '0.10',
        fecha: '2042-03-07T15:00:00.000Z',
      });

      const resultado = await reporte('2042-03-01', '2042-03-31');

      expect(resultado).toMatchObject({
        ventasBrutas: 8641975.73,
        creditosAprobados: 0.1,
        ventasNetas: 8641975.63,
        costoVendido: 7000000.15,
        utilidadBruta: 1641975.48,
        margen: 0.19,
      });
      expect(resultado.dias[0]).toEqual({
        fecha: '2042-03-05',
        ventasBrutas: 0.5,
        creditosAprobados: 0,
        ventasNetas: 0.5,
        costoVendido: 0.22,
        utilidadBruta: 0.28,
      });
    });

    it('el total suma días distintos sin errores de redondeo', async function () {
      await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: '0.10', costo: '0.10' }],
      });
      await crearEntrega({
        fechaEntrega: '2042-03-06T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: '0.20', costo: '0.20' }],
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toMatchObject({
        ventasBrutas: 0.3,
        costoVendido: 0.3,
        utilidadBruta: 0,
        margen: 0,
      });
    });

    it('redondea el margen a cuatro decimales con mitad hacia arriba', async function () {
      await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 3, costo: 1 }],
      });

      expect((await reporte('2042-03-01', '2042-03-31')).margen).toBe(0.6667);
    });
  });

  describe('costo cero', function () {
    it('cuenta las líneas con costo unitario cero del período y las incluye en ventas', async function () {
      await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [
          { cantidad: 2, precio: 100, costo: 0 },
          { cantidad: 1, precio: 50, costo: '0.01' },
          { cantidad: 4, precio: 10, costo: '0.00' },
        ],
      });
      await crearEntrega({
        fechaEntrega: '2042-04-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 100, costo: 0 }],
      });
      await crearEntrega({
        estadoPedido: 'en_reparto',
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 100, costo: 0 }],
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toMatchObject({
        ventasBrutas: 290,
        costoVendido: 0.01,
        utilidadBruta: 289.99,
        lineasSinCosto: 2,
      });
    });
  });

  describe('rango vacío', function () {
    it('devuelve ceros, margen null y sin días', async function () {
      await crearEntrega({
        fechaEntrega: '2042-02-28T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 100, costo: 0 }],
      });

      expect(await reporte('2042-03-01', '2042-03-31')).toEqual(vacio('2042-03-01', '2042-03-31'));
    });
  });

  describe('subtotales diarios', function () {
    it('las sumas por día coinciden con cada total y los días van en orden ascendente', async function () {
      const [a] = await crearEntrega({
        fechaEntrega: '2042-03-03T15:00:00.000Z',
        lineas: [
          { cantidad: 3, precio: '1999.99', costo: '1200.33' },
          { cantidad: 2, precio: '0.35', costo: 0 },
        ],
      });
      const [b] = await crearEntrega({
        fechaEntrega: '2042-03-17T15:00:00.000Z',
        lineas: [{ cantidad: 11, precio: '45.45', costo: '30.30' }],
      });
      await crearEntrega({
        fechaEntrega: '2042-03-03T20:00:00.000Z',
        lineas: [{ cantidad: 1, precio: '0.01', costo: '0.02' }],
      });
      await crearDevolucion(a, {
        estado: 'aprobada',
        monto: '1999.99',
        fecha: '2042-03-10T15:00:00.000Z',
      });
      await crearDevolucion(b, {
        estado: 'aprobada',
        monto: '90.90',
        fecha: '2042-03-25T15:00:00.000Z',
      });

      const resultado = await reporte('2042-03-01', '2042-03-31');

      expect(
        resultado.dias.map(function (dia) {
          return dia.fecha;
        }),
      ).toEqual(['2042-03-03', '2042-03-10', '2042-03-17', '2042-03-25']);
      for (const campo of CAMPOS_DIA) {
        const centavos = resultado.dias.reduce(function (suma: number, dia: UtilidadDelDia) {
          return suma + Math.round(dia[campo] * 100);
        }, 0);
        expect(centavos).toBe(Math.round(resultado[campo] * 100));
      }
      for (const dia of resultado.dias) {
        expect(Math.round(dia.ventasNetas * 100)).toBe(
          Math.round((dia.ventasBrutas - dia.creditosAprobados) * 100),
        );
        expect(Math.round(dia.utilidadBruta * 100)).toBe(
          Math.round((dia.ventasNetas - dia.costoVendido) * 100),
        );
      }
      expect(resultado).toMatchObject({
        ventasBrutas: 6500.63,
        creditosAprobados: 2090.89,
        ventasNetas: 4409.74,
        costoVendido: 3934.31,
        utilidadBruta: 475.43,
        lineasSinCosto: 1,
      });
    });
  });

  describe('respuesta mínima', function () {
    it('no incluye datos personales, productos ni identificadores', async function () {
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      await crearEntrega({
        fechaEntrega: '2042-03-05T15:00:00.000Z',
        lineas: [{ cantidad: 1, precio: 100, costo: 40 }],
      });

      const respuesta = await consultar(tokenDueno, RANGO).expect(200);

      expect(Object.keys(respuesta.body as object).sort()).toEqual([
        'costoVendido',
        'creditosAprobados',
        'desde',
        'dias',
        'hasta',
        'lineasSinCosto',
        'margen',
        'utilidadBruta',
        'ventasBrutas',
        'ventasNetas',
      ]);
      expect(Object.keys((respuesta.body as ReporteUtilidad).dias[0]).sort()).toEqual([
        'costoVendido',
        'creditosAprobados',
        'fecha',
        'utilidadBruta',
        'ventasBrutas',
        'ventasNetas',
      ]);
      expect(respuesta.text).not.toContain(cliente.nombre);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(
        buscarClaves(
          respuesta.body,
          /cliente|telefono|direccion|nombre|id$|numero|producto|variante/i,
        ),
      ).toEqual([]);
    });
  });

  describe('validación', function () {
    it.each([
      ['', 'La fecha desde es obligatoria'],
      ['?desde=2042-03-01', 'La fecha hasta es obligatoria'],
      ['?desde=2042-3-1&hasta=2042-03-31', 'La fecha desde debe tener el formato AAAA-MM-DD'],
      ['?desde=2042-03-01&hasta=2042-02-30', 'La fecha hasta no es una fecha válida'],
    ])('rechaza %s con 400', async function (consulta, mensaje) {
      const respuesta = await consultar(tokenDueno, consulta).expect(400);

      expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
    });

    it('rechaza un rango invertido con 400', async function () {
      const respuesta = await consultar(tokenDueno, '?desde=2042-03-02&hasta=2042-03-01').expect(
        400,
      );

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_RANGO_INVERTIDO);
    });

    it('rechaza filtros no soportados', async function () {
      await consultar(tokenDueno, `${RANGO}&estado=entregado`).expect(400);
    });
  });
});
