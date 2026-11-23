import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { DetalleCuadre, Permiso, RespuestaInicioSesion, Rol } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { limpiarExcepciones } from './excepciones-prueba';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-detalle-cuadre-1';
const PREFIJO_TELEFONO = '3990025';
const RUTA = '/api/finanzas/cuadres';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_INEXISTENTE = 'El cuadre no existe';

interface DatosPago {
  monto?: string | number;
  fecha?: Date;
  recibidoPorId?: number;
}

describe('Detalle de un cuadre de efectivo (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let repartidor: { id: number; nombre: string; telefono: string };
  let cliente: { id: number; nombre: string; telefono: string; direccion: string };
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(id: number | string, token = tokenEncargada) {
    return request(app.getHttpServer())
      .get(`${RUTA}/${id}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function crearUsuario(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Detalle cuadre e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, nombre: usuario.nombre, telefono };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearCuadre(
    esperado: string | number = 10000,
    entregado: string | number = esperado,
    fecha?: Date,
  ) {
    return prisma.cuadreEfectivo.create({
      data: {
        distribuidorId: repartidor.id,
        recibidoPorId: idEncargada,
        fecha,
        montoEsperado: esperado,
        montoEntregado: entregado,
        diferencia: Number(entregado) - Number(esperado),
      },
    });
  }

  async function crearPago(cuadreId: number | null, datos: DatosPago = {}) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: cliente.id,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: repartidor.id,
        total: 50000,
        fechaEntrega: new Date(),
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    const factura = await prisma.factura.create({
      data: {
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total: 50000,
        saldo: 0,
        estado: 'pagada',
      },
    });
    const pago = await prisma.pago.create({
      data: {
        facturaId: factura.id,
        monto: datos.monto ?? 1000,
        medio: 'efectivo',
        recibidoPorId: datos.recibidoPorId ?? repartidor.id,
        confirmado: cuadreId !== null,
        confirmadoPorId: cuadreId !== null ? idEncargada : null,
        cuadreId,
        fecha: datos.fecha,
      },
    });
    return { id: pago.id, facturaNumero: factura.numero, pedidoNumero: pedido.numero };
  }

  async function limpiar() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    const ids = [...pedidos];
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { distribuidor: usuario } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    await prisma.cliente.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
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
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } }))
      .id;
  });

  beforeEach(async function () {
    repartidor = await crearUsuario('100', 'distribuidor');
    const creado = await prisma.cliente.create({
      data: {
        nombre: 'Cliente detalle cuadre',
        telefono: `${PREFIJO_TELEFONO}900`,
        direccion: 'Calle Privada 45 # 6-78',
      },
    });
    cliente = {
      id: creado.id,
      nombre: creado.nombre,
      telefono: creado.telefono,
      direccion: creado.direccion,
    };
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño, la encargada y el desarrollador consultan el detalle', async function () {
      const cuadre = await crearCuadre();
      const desarrollador = await crearUsuario('001', 'desarrollador');
      const token = await entrar(desarrollador.telefono, CONTRASENA_PRUEBA);

      await consultar(cuadre.id, tokenDueno).expect(200);
      await consultar(cuadre.id, tokenEncargada).expect(200);
      await consultar(cuadre.id, token).expect(200);
    });

    it.each([
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s sin cuadres.registrar recibe 403 sin datos', async function (_rol, token) {
      const cuadre = await crearCuadre('76543.21');

      const respuesta = await consultar(cuadre.id, token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('76543');
    });

    it('sin sesión responde 401', async function () {
      const cuadre = await crearCuadre();

      await request(app.getHttpServer()).get(`${RUTA}/${cuadre.id}`).expect(401);
    });

    it('quitar cuadres.registrar retira el acceso y concederlo lo da, con el mismo token', async function () {
      const cuadre = await crearCuadre();
      const encargada = await crearUsuario('002', 'encargada');
      const empacador = await crearUsuario('003', 'empacador');
      const tokenNueva = await entrar(encargada.telefono, CONTRASENA_PRUEBA);
      const tokenEmpacadorNuevo = await entrar(empacador.telefono, CONTRASENA_PRUEBA);

      await ajustarPermiso(encargada.id, 'cuadres.registrar', 'quitado');
      await ajustarPermiso(empacador.id, 'cuadres.registrar', 'concedido');

      await consultar(cuadre.id, tokenNueva).expect(403);
      await consultar(cuadre.id, tokenEmpacadorNuevo).expect(200);
    });
  });

  describe('contenido y privacidad', function () {
    it('devuelve el resumen guardado y los pagos ligados, sin recalcular montos', async function () {
      const encargada = await prisma.usuario.findUniqueOrThrow({ where: { id: idEncargada } });
      const fecha = new Date('2026-11-18T19:00:00.000Z');
      const cuadre = await crearCuadre('999.99', '1000.5', fecha);
      const primero = await crearPago(cuadre.id, {
        monto: '600.25',
        fecha: new Date('2026-11-17T10:00:00.000Z'),
      });
      const segundo = await crearPago(cuadre.id, {
        monto: '399.75',
        fecha: new Date('2026-11-18T09:30:00.000Z'),
      });

      const respuesta = await consultar(cuadre.id).expect(200);

      expect(respuesta.body).toEqual({
        id: cuadre.id,
        fecha: fecha.toISOString(),
        repartidor: { id: repartidor.id, nombre: repartidor.nombre },
        recibidoPor: { id: idEncargada, nombre: encargada.nombre },
        montoEsperado: 999.99,
        montoEntregado: 1000.5,
        diferencia: 0.51,
        cantidadPagos: 2,
        pagos: [
          {
            id: primero.id,
            monto: 600.25,
            fecha: '2026-11-17T10:00:00.000Z',
            factura: { numero: primero.facturaNumero },
            pedido: { numero: primero.pedidoNumero },
            cliente: { id: cliente.id, nombre: cliente.nombre },
            recibidoPor: { id: repartidor.id, nombre: repartidor.nombre },
            excepcion: null,
          },
          {
            id: segundo.id,
            monto: 399.75,
            fecha: '2026-11-18T09:30:00.000Z',
            factura: { numero: segundo.facturaNumero },
            pedido: { numero: segundo.pedidoNumero },
            cliente: { id: cliente.id, nombre: cliente.nombre },
            recibidoPor: { id: repartidor.id, nombre: repartidor.nombre },
            excepcion: null,
          },
        ],
      });
    });

    it('cada pago informa quién lo recibió aunque difiera del repartidor del cuadre', async function () {
      const otro = await crearUsuario('010', 'distribuidor');
      const cuadre = await crearCuadre();
      await crearPago(cuadre.id, { recibidoPorId: otro.id });

      const [pago] = ((await consultar(cuadre.id).expect(200)).body as DetalleCuadre).pagos;

      expect(pago.recibidoPor).toEqual({ id: otro.id, nombre: otro.nombre });
    });

    it('no incluye pagos de otros cuadres ni pagos sin cuadre', async function () {
      const cuadre = await crearCuadre();
      const otroCuadre = await crearCuadre();
      const propio = await crearPago(cuadre.id);
      await crearPago(otroCuadre.id);
      await crearPago(null);

      const cuerpo = (await consultar(cuadre.id).expect(200)).body as DetalleCuadre;

      expect(
        cuerpo.pagos.map(function (pago) {
          return pago.id;
        }),
      ).toEqual([propio.id]);
      expect(cuerpo.cantidadPagos).toBe(1);
    });

    it('un cuadre sin pagos devuelve la lista vacía', async function () {
      const cuadre = await crearCuadre(0, 0);

      expect(await consultar(cuadre.id).expect(200)).toMatchObject({
        body: { cantidadPagos: 0, pagos: [], montoEsperado: 0, diferencia: 0 },
      });
    });

    it('no expone teléfonos, direcciones, costos ni campos internos', async function () {
      const encargada = await prisma.usuario.findUniqueOrThrow({ where: { id: idEncargada } });
      const cuadre = await crearCuadre();
      await crearPago(cuadre.id);

      const respuesta = await consultar(cuadre.id).expect(200);

      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      expect(respuesta.text).not.toContain(repartidor.telefono);
      expect(respuesta.text).not.toContain(encargada.telefono);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /telefono|direccion|correo|rol|saldo|total|medio|confirmad|cuadreId|origen|clave|estado|_count|distribuidor/i,
        ),
      ).toEqual([]);
    });
  });

  describe('orden de pagos', function () {
    it('ordena los pagos por fecha ascendente con id como desempate', async function () {
      const cuadre = await crearCuadre();
      const tarde = await crearPago(cuadre.id, { fecha: new Date('2026-11-15T10:00:00.000Z') });
      const empateA = await crearPago(cuadre.id, { fecha: new Date('2026-11-12T10:00:00.000Z') });
      const empateB = await crearPago(cuadre.id, { fecha: new Date('2026-11-12T10:00:00.000Z') });
      const temprano = await crearPago(cuadre.id, { fecha: new Date('2026-11-10T10:00:00.000Z') });

      const cuerpo = (await consultar(cuadre.id).expect(200)).body as DetalleCuadre;

      expect(
        cuerpo.pagos.map(function (pago) {
          return pago.id;
        }),
      ).toEqual([temprano.id, empateA.id, empateB.id, tarde.id]);
    });
  });

  describe('identificadores', function () {
    it.each(['abc', '1.5', '1e3'])('un id no entero (%s) responde 400', async function (id) {
      const respuesta = await consultar(id).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([
        'El id debe ser un número entero',
      ]);
    });

    it.each([2147483647, 2147483648, 0, -1])(
      'un cuadre inexistente o fuera de rango (%s) responde 404',
      async function (id) {
        const respuesta = await consultar(id).expect(404);

        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_INEXISTENTE);
      },
    );

    it.each(['efectivo-pendiente', 'repartidores'])(
      'la ruta retirada %s se trata como un id inválido y no devuelve datos',
      async function (ruta) {
        const respuesta = await request(app.getHttpServer())
          .get(`${RUTA}/${ruta}`)
          .set('Authorization', `Bearer ${tokenEncargada}`)
          .expect(400);

        expect(Array.isArray(respuesta.body)).toBe(false);
        expect(respuesta.body).not.toHaveProperty('repartidores');
      },
    );
  });

  describe('solo lectura', function () {
    it('consultar no modifica el cuadre, sus pagos ni sus facturas', async function () {
      const cuadre = await crearCuadre();
      await crearPago(cuadre.id);
      await crearPago(cuadre.id);
      function leer() {
        return Promise.all([
          prisma.cuadreEfectivo.findUniqueOrThrow({ where: { id: cuadre.id } }),
          prisma.pago.findMany({ where: { cuadreId: cuadre.id }, orderBy: { id: 'asc' } }),
          prisma.factura.findMany({
            where: { pedidoId: { in: [...pedidos] } },
            orderBy: { id: 'asc' },
          }),
          prisma.cuadreEfectivo.count(),
        ]);
      }
      const antes = await leer();

      await consultar(cuadre.id, tokenEncargada).expect(200);
      await consultar(cuadre.id, tokenDueno).expect(200);

      expect(await leer()).toEqual(antes);
    });
  });
});
