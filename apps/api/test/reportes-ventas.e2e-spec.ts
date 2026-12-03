import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoFactura,
  Permiso,
  ReporteVentas,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { buscarClaves, clavesConCosto } from './detector-claves';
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
const CONTRASENA_PRUEBA = 'clave-reportes-1';
const PREFIJO_TELEFONO = '3990028';
const RUTA = '/api/reportes/ventas';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_RANGO_INVERTIDO = 'La fecha desde no puede ser posterior a la fecha hasta';

interface DatosFactura {
  fecha: string;
  total: string | number;
  estado?: EstadoFactura;
}

describe('Reporte de ventas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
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
      .body as ReporteVentas;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Reportes e2e ${sufijo}`,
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

  async function crearFactura(datos: DatosFactura) {
    const estado = datos.estado ?? 'pendiente';
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: estado === 'anulada' ? 'cancelado' : 'facturado',
        total: datos.total,
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    return prisma.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        fecha: new Date(datos.fecha),
        formaPago: 'contado',
        total: datos.total,
        saldo: estado === 'pagada' ? 0 : datos.total,
        estado,
      },
    });
  }

  async function limpiar() {
    const ids = [...pedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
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
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await reporte('2041-03-01', '2041-03-31');
      await reporte('2041-03-01', '2041-03-31', desarrollador.token);
    });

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
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s sin reportes.ver recibe 403', async function (_rol, token) {
      const respuesta = await consultar(token(), '?desde=2041-03-01&hasta=2041-03-31').expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer())
        .get(`${RUTA}?desde=2041-03-01&hasta=2041-03-31`)
        .expect(401);
    });

    it('quitar reportes.ver retira el acceso y concederlo lo da, con el mismo token si la cuenta no exige MFA', async function () {
      const dueno = await crearUsuarioPrueba('002', 'dueno');
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await consultar(dueno.token, '?desde=2041-03-01&hasta=2041-03-31').expect(200);
      await consultar(encargada.token, '?desde=2041-03-01&hasta=2041-03-31').expect(403);

      await ajustarPermiso(dueno.id, 'reportes.ver', 'quitado');
      await ajustarPermiso(encargada.id, 'reportes.ver', 'concedido');

      await consultar(dueno.token, '?desde=2041-03-01&hasta=2041-03-31').expect(401);
      await consultar(await reingresar(dueno), '?desde=2041-03-01&hasta=2041-03-31').expect(403);
      await consultar(encargada.token, '?desde=2041-03-01&hasta=2041-03-31').expect(200);
    });
  });

  describe('límites de fecha en hora de Bogotá', function () {
    it('incluye desde el inicio del primer día hasta el final del último, ambos inclusive', async function () {
      await crearFactura({ fecha: '2041-03-10T04:59:59.999Z', total: 1 });
      await crearFactura({ fecha: '2041-03-10T05:00:00.000Z', total: 10 });
      await crearFactura({ fecha: '2041-03-13T04:59:59.999Z', total: 20 });
      await crearFactura({ fecha: '2041-03-13T05:00:00.000Z', total: 300 });

      const resultado = await reporte('2041-03-10', '2041-03-12');

      expect(resultado).toEqual({
        desde: '2041-03-10',
        hasta: '2041-03-12',
        cantidad: 2,
        total: 30,
        dias: [
          { fecha: '2041-03-10', cantidad: 1, total: 10 },
          { fecha: '2041-03-12', cantidad: 1, total: 20 },
        ],
      });
    });

    it('agrupa por día de Bogotá y no por día UTC', async function () {
      await crearFactura({ fecha: '2041-03-11T03:00:00.000Z', total: 5 });
      await crearFactura({ fecha: '2041-03-10T15:00:00.000Z', total: 7 });
      await crearFactura({ fecha: '2041-03-11T05:00:00.000Z', total: 11 });

      const resultado = await reporte('2041-03-10', '2041-03-11');

      expect(resultado.dias).toEqual([
        { fecha: '2041-03-10', cantidad: 2, total: 12 },
        { fecha: '2041-03-11', cantidad: 1, total: 11 },
      ]);
      expect(resultado).toMatchObject({ cantidad: 3, total: 23 });
    });

    it('con desde igual a hasta resume un solo día completo', async function () {
      await crearFactura({ fecha: '2041-03-09T23:00:00.000Z', total: 100 });
      await crearFactura({ fecha: '2041-03-10T05:00:00.000Z', total: 40 });
      await crearFactura({ fecha: '2041-03-11T04:59:59.999Z', total: 2 });

      expect(await reporte('2041-03-10', '2041-03-10')).toEqual({
        desde: '2041-03-10',
        hasta: '2041-03-10',
        cantidad: 2,
        total: 42,
        dias: [{ fecha: '2041-03-10', cantidad: 2, total: 42 }],
      });
    });

    it('ordena los subtotales por fecha ascendente y omite los días sin facturas', async function () {
      await crearFactura({ fecha: '2041-04-20T15:00:00.000Z', total: 3 });
      await crearFactura({ fecha: '2041-04-02T15:00:00.000Z', total: 1 });
      await crearFactura({ fecha: '2041-04-15T15:00:00.000Z', total: 2 });

      const resultado = await reporte('2041-04-01', '2041-04-30');

      expect(
        resultado.dias.map(function (dia) {
          return dia.fecha;
        }),
      ).toEqual(['2041-04-02', '2041-04-15', '2041-04-20']);
    });
  });

  describe('estados de factura', function () {
    it('excluye las anuladas e incluye pendientes y pagadas', async function () {
      await crearFactura({ fecha: '2041-05-05T15:00:00.000Z', total: 1000 });
      await crearFactura({ fecha: '2041-05-05T16:00:00.000Z', total: 2000, estado: 'pagada' });
      await crearFactura({ fecha: '2041-05-05T17:00:00.000Z', total: 4000, estado: 'anulada' });
      await crearFactura({ fecha: '2041-05-06T17:00:00.000Z', total: 8000, estado: 'anulada' });

      expect(await reporte('2041-05-01', '2041-05-31')).toEqual({
        desde: '2041-05-01',
        hasta: '2041-05-31',
        cantidad: 2,
        total: 3000,
        dias: [{ fecha: '2041-05-05', cantidad: 2, total: 3000 }],
      });
    });

    it('un rango con solo facturas anuladas queda vacío', async function () {
      await crearFactura({ fecha: '2041-05-05T15:00:00.000Z', total: 500, estado: 'anulada' });

      expect(await reporte('2041-05-05', '2041-05-05')).toMatchObject({
        cantidad: 0,
        total: 0,
        dias: [],
      });
    });
  });

  describe('decimales', function () {
    it('suma los centavos de forma exacta por día y en total', async function () {
      await crearFactura({ fecha: '2041-06-01T15:00:00.000Z', total: '0.10' });
      await crearFactura({ fecha: '2041-06-01T16:00:00.000Z', total: '0.20' });
      await crearFactura({ fecha: '2041-06-02T15:00:00.000Z', total: '1234567.89' });
      await crearFactura({ fecha: '2041-06-02T16:00:00.000Z', total: '0.01' });
      await crearFactura({ fecha: '2041-06-03T15:00:00.000Z', total: '9999999999.99' });
      await crearFactura({ fecha: '2041-06-03T16:00:00.000Z', total: '9999999999.99' });

      const resultado = await reporte('2041-06-01', '2041-06-03');

      expect(resultado.dias).toEqual([
        { fecha: '2041-06-01', cantidad: 2, total: 0.3 },
        { fecha: '2041-06-02', cantidad: 2, total: 1234567.9 },
        { fecha: '2041-06-03', cantidad: 2, total: 19999999999.98 },
      ]);
      expect(resultado.cantidad).toBe(6);
      expect(resultado.total).toBe(20001234568.18);
    });

    it('el total general suma los subtotales de días distintos sin errores de redondeo', async function () {
      await crearFactura({ fecha: '2041-06-10T15:00:00.000Z', total: '0.10' });
      await crearFactura({ fecha: '2041-06-11T15:00:00.000Z', total: '0.20' });

      const resultado = await reporte('2041-06-10', '2041-06-11');

      expect(resultado.dias).toEqual([
        { fecha: '2041-06-10', cantidad: 1, total: 0.1 },
        { fecha: '2041-06-11', cantidad: 1, total: 0.2 },
      ]);
      expect(resultado.total).toBe(0.3);
    });
  });

  describe('rango vacío', function () {
    it('sin facturas devuelve cantidad y total en cero y sin días', async function () {
      await crearFactura({ fecha: '2041-07-31T15:00:00.000Z', total: 900 });

      expect(await reporte('2041-08-01', '2041-08-31')).toEqual({
        desde: '2041-08-01',
        hasta: '2041-08-31',
        cantidad: 0,
        total: 0,
        dias: [],
      });
    });
  });

  describe('respuesta mínima', function () {
    it('no incluye datos personales, costos, identificadores ni utilidad', async function () {
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      await crearFactura({ fecha: '2041-09-01T15:00:00.000Z', total: 5000 });

      const respuesta = await consultar(tokenDueno, '?desde=2041-09-01&hasta=2041-09-01').expect(
        200,
      );

      expect(Object.keys(respuesta.body as object).sort()).toEqual([
        'cantidad',
        'desde',
        'dias',
        'hasta',
        'total',
      ]);
      expect(Object.keys((respuesta.body as ReporteVentas).dias[0]).sort()).toEqual([
        'cantidad',
        'fecha',
        'total',
      ]);
      expect(respuesta.text).not.toContain(cliente.nombre);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(respuesta.body, /cliente|telefono|direccion|nombre|id$|utilidad|numero/i),
      ).toEqual([]);
    });
  });

  describe('validación', function () {
    it.each([
      ['', ['La fecha desde es obligatoria']],
      ['?hasta=2041-03-31', ['La fecha desde es obligatoria']],
      ['?desde=2041-03-01', ['La fecha hasta es obligatoria']],
      ['?desde=2041-3-1&hasta=2041-03-31', ['La fecha desde debe tener el formato AAAA-MM-DD']],
      ['?desde=2041-02-30&hasta=2041-03-31', ['La fecha desde no es una fecha válida']],
      ['?desde=2041-03-01&hasta=31-03-2041', ['La fecha hasta debe tener el formato AAAA-MM-DD']],
      ['?desde=2041-03-01&hasta=2041-13-01', ['La fecha hasta no es una fecha válida']],
      [
        '?desde=2041-03-01&desde=2041-03-02&hasta=2041-03-31',
        ['La fecha desde debe tener el formato AAAA-MM-DD'],
      ],
    ])('rechaza %s con 400', async function (consulta, mensajes) {
      const respuesta = await consultar(tokenDueno, consulta).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual(
        expect.arrayContaining(mensajes),
      );
    });

    it('rechaza un rango invertido con 400', async function () {
      const respuesta = await consultar(tokenDueno, '?desde=2041-03-02&hasta=2041-03-01').expect(
        400,
      );

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_RANGO_INVERTIDO);
    });

    it('rechaza filtros no soportados', async function () {
      await consultar(tokenDueno, '?desde=2041-03-01&hasta=2041-03-31&estado=pagada').expect(400);
    });

    it('valida el permiso antes que la consulta', async function () {
      const respuesta = await consultar(tokenEncargada, '?desde=mal').expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });
  });

  describe('solo lectura', function () {
    it('consultar no modifica facturas, pedidos, pagos ni movimientos', async function () {
      await crearFactura({ fecha: '2041-10-01T15:00:00.000Z', total: 700 });
      await crearFactura({ fecha: '2041-10-01T16:00:00.000Z', total: 300, estado: 'anulada' });
      async function estado() {
        return {
          facturas: await prisma.factura.findMany({ orderBy: { id: 'asc' } }),
          pedidos: await prisma.pedido.findMany({ orderBy: { id: 'asc' } }),
          pagos: await prisma.pago.count(),
          movimientos: await prisma.movimientoInventario.count(),
        };
      }
      const antes = await estado();

      await reporte('2041-10-01', '2041-10-01');
      await reporte('2041-01-01', '2041-12-31');

      expect(await estado()).toEqual(antes);
    });

    it.each(['post', 'put', 'patch', 'delete'] as const)(
      'no expone %s sobre la ruta',
      async function (metodo) {
        await request(app.getHttpServer())
          [metodo](`${RUTA}?desde=2041-03-01&hasta=2041-03-31`)
          .set('Authorization', `Bearer ${tokenDueno}`)
          .expect(404);
      },
    );
  });
});
