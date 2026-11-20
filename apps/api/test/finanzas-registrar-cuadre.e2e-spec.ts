import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  CuadreRegistrado,
  EstadoFactura,
  MedioPago,
  Permiso,
  RespuestaInicioSesion,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { FinanzasRepository } from './../src/finanzas/finanzas.repository';
import { PrismaService } from './../src/prisma/prisma.service';
import { cargarExcepcionesHistoricas, limpiarExcepciones } from './excepciones-prueba';
import { clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-cuadre-1';
const PREFIJO_TELEFONO = '3990023';
const RUTA = '/api/finanzas/cuadres';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_SIN_EFECTIVO = 'Esta persona no tiene efectivo pendiente de cuadre';

interface DatosFactura {
  saldo?: string | number;
  estado?: EstadoFactura;
}

interface DatosPago {
  monto?: string | number;
  medio?: MedioPago;
  confirmado?: boolean;
  cuadreId?: number | null;
}

describe('Registro de cuadres de efectivo (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idDueno: number;
  let idEncargada: number;
  let idCliente: number;
  let repartidor: { id: number; nombre: string; token: string };
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function registrar(cuerpo: object, token = tokenEncargada) {
    return request(app.getHttpServer())
      .post(RUTA)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cuadre e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      token: await entrar(telefono, CONTRASENA_PRUEBA),
    };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearFactura(datos: DatosFactura = {}) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: repartidor.id,
        total: 100000,
        fechaEntrega: new Date(),
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    return prisma.factura.create({
      data: {
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total: 100000,
        saldo: datos.saldo ?? 100000,
        estado: datos.estado ?? 'pendiente',
      },
    });
  }

  function crearPago(facturaId: number, datos: DatosPago = {}, recibidoPorId = repartidor.id) {
    const confirmado = datos.confirmado ?? false;
    return prisma.pago.create({
      data: {
        facturaId,
        monto: datos.monto ?? 10000,
        medio: datos.medio ?? 'efectivo',
        recibidoPorId,
        confirmado,
        confirmadoPorId: confirmado ? idDueno : null,
        cuadreId: datos.cuadreId ?? null,
      },
    });
  }

  function leerFactura(id: number) {
    return prisma.factura.findUniqueOrThrow({
      where: { id },
      select: { saldo: true, estado: true, actualizadoEn: true },
    });
  }

  function pagosDe(facturaIds: number[]) {
    return prisma.pago.findMany({
      where: { facturaId: { in: facturaIds } },
      orderBy: { id: 'asc' },
    });
  }

  function cuadresDe(repartidorId: number) {
    return prisma.cuadreEfectivo.findMany({
      where: { distribuidorId: repartidorId },
      orderBy: { id: 'asc' },
    });
  }

  async function foto(facturaIds: number[]) {
    return {
      facturas: await prisma.factura.findMany({
        where: { id: { in: facturaIds } },
        orderBy: { id: 'asc' },
      }),
      pagos: await pagosDe(facturaIds),
      cuadres: await prisma.cuadreEfectivo.count(),
    };
  }

  function demorarListaDePagos() {
    const repositorio = app.get(FinanzasRepository, { strict: false });
    const original = repositorio.listarPagosPorCuadrar.bind(repositorio);
    return jest
      .spyOn(repositorio, 'listarPagosPorCuadrar')
      .mockImplementation(async function (tx, repartidorId) {
        const resultado = await original(tx, repartidorId);
        await new Promise(function (resolver) {
          setTimeout(resolver, 150);
        });
        return resultado;
      });
  }

  async function limpiar() {
    const ids = [...pedidos];
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { distribuidor: usuario } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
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
    idDueno = (
      await prisma.usuario.findUniqueOrThrow({
        where: { telefono: process.env.SEMILLA_DUENO_TELEFONO as string },
      })
    ).id;
    idEncargada = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } }))
      .id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
  });

  beforeEach(async function () {
    repartidor = await crearUsuarioPrueba('100', 'distribuidor');
  });

  afterEach(async function () {
    jest.restoreAllMocks();
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it.each([
      [
        'dueño',
        function () {
          return tokenDueno;
        },
        function () {
          return idDueno;
        },
      ],
      [
        'encargada',
        function () {
          return tokenEncargada;
        },
        function () {
          return idEncargada;
        },
      ],
    ])('el %s registra el cuadre y queda como quien lo recibió', async function (_rol, token, id) {
      const factura = await crearFactura();
      const pago = await crearPago(factura.id);

      await registrar({ repartidorId: repartidor.id, montoEntregado: 10000 }, token()).expect(201);

      const [cuadre] = await cuadresDe(repartidor.id);
      expect(cuadre.recibidoPorId).toBe(id());
      expect((await pagosDe([factura.id]))[0]).toMatchObject({
        id: pago.id,
        confirmado: true,
        confirmadoPorId: id(),
        cuadreId: cuadre.id,
      });
    });

    it('el desarrollador registra cuadres', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');
      const factura = await crearFactura();
      await crearPago(factura.id);

      await registrar(
        { repartidorId: repartidor.id, montoEntregado: 10000 },
        desarrollador.token,
      ).expect(201);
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
    ])('el %s sin cuadres.registrar recibe 403 sin cambios', async function (_rol, token) {
      const factura = await crearFactura();
      await crearPago(factura.id);
      const antes = await foto([factura.id]);

      const respuesta = await registrar(
        { repartidorId: repartidor.id, montoEntregado: 10000 },
        token(),
      ).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      expect(await foto([factura.id])).toEqual(antes);
    });

    it('el propio repartidor no puede cuadrar su efectivo', async function () {
      const factura = await crearFactura();
      await crearPago(factura.id);

      await registrar(
        { repartidorId: repartidor.id, montoEntregado: 10000 },
        repartidor.token,
      ).expect(403);

      expect(await cuadresDe(repartidor.id)).toEqual([]);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer())
        .post(RUTA)
        .send({ repartidorId: repartidor.id, montoEntregado: 0 })
        .expect(401);
    });

    it('quitar cuadres.registrar lo impide y concederlo lo permite, con el mismo token', async function () {
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      const empacador = await crearUsuarioPrueba('003', 'empacador');
      const factura = await crearFactura();
      await crearPago(factura.id);
      await ajustarPermiso(encargada.id, 'cuadres.registrar', 'quitado');
      await ajustarPermiso(empacador.id, 'cuadres.registrar', 'concedido');

      await registrar({ repartidorId: repartidor.id, montoEntregado: 0 }, encargada.token).expect(
        403,
      );
      await registrar({ repartidorId: repartidor.id, montoEntregado: 0 }, empacador.token).expect(
        201,
      );
    });
  });

  describe('validación', function () {
    it.each([
      ['sin repartidor', { montoEntregado: 1000 }, 'La persona responsable es obligatoria'],
      [
        'repartidor 0',
        { repartidorId: 0, montoEntregado: 1000 },
        'La persona responsable debe ser un número entero positivo',
      ],
      [
        'repartidor negativo',
        { repartidorId: -3, montoEntregado: 1000 },
        'La persona responsable debe ser un número entero positivo',
      ],
      [
        'repartidor decimal',
        { repartidorId: 1.5, montoEntregado: 1000 },
        'La persona responsable debe ser un número entero positivo',
      ],
      [
        'repartidor en texto',
        { repartidorId: '5', montoEntregado: 1000 },
        'La persona responsable debe ser un número entero positivo',
      ],
      [
        'repartidor fuera de rango',
        { repartidorId: 2147483648, montoEntregado: 1000 },
        'La persona responsable debe ser un número entero positivo',
      ],
      ['sin monto', { repartidorId: 1 }, 'El monto entregado es obligatorio'],
      [
        'monto negativo',
        { repartidorId: 1, montoEntregado: -1 },
        'El monto entregado no puede ser negativo',
      ],
      [
        'monto con tres decimales',
        { repartidorId: 1, montoEntregado: 10.005 },
        'El monto entregado debe ser un número con máximo 2 decimales',
      ],
      [
        'monto en texto',
        { repartidorId: 1, montoEntregado: '1000' },
        'El monto entregado debe ser un número con máximo 2 decimales',
      ],
      [
        'monto demasiado alto',
        { repartidorId: 1, montoEntregado: 10000000000 },
        'El monto entregado es demasiado alto',
      ],
    ])('rechaza %s con 400', async function (_caso, cuerpo, esperado) {
      const respuesta = await registrar(cuerpo).expect(400);

      expect(mensaje(respuesta)).toEqual([esperado]);
    });

    it.each([
      ['montoEsperado', { montoEsperado: 10000 }],
      ['diferencia', { diferencia: 0 }],
      ['recibidoPorId', { recibidoPorId: 1 }],
    ])('no acepta %s del cliente y no escribe nada', async function (_campo, extra) {
      const factura = await crearFactura();
      await crearPago(factura.id);
      const antes = await foto([factura.id]);

      await registrar({ repartidorId: repartidor.id, montoEntregado: 10000, ...extra }).expect(400);

      expect(await foto([factura.id])).toEqual(antes);
    });
  });

  describe('cálculo exacto y saldos', function () {
    it('calcula el esperado con decimales exactos, confirma los pagos y registra el cuadre', async function () {
      const factura = await crearFactura({ saldo: 100000 });
      await crearPago(factura.id, { monto: '0.1' });
      await crearPago(factura.id, { monto: '0.2' });
      await crearPago(factura.id, { monto: '1000' });

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 1000.3,
      }).expect(201);

      const cuerpo = respuesta.body as CuadreRegistrado;
      const [cuadre] = await cuadresDe(repartidor.id);
      expect(cuerpo).toEqual({
        id: cuadre.id,
        fecha: cuadre.fecha.toISOString(),
        repartidor: { id: repartidor.id, nombre: repartidor.nombre },
        montoEsperado: 1000.3,
        montoEntregado: 1000.3,
        diferencia: 0,
        cantidadPagos: 3,
        facturas: [{ numero: factura.numero, saldo: 98999.7, estado: 'pendiente' }],
      });
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(cuadre.montoEsperado.toString()).toBe('1000.3');
      expect(cuadre.montoEntregado.toString()).toBe('1000.3');
      expect(cuadre.diferencia.toString()).toBe('0');
      expect(cuadre.recibidoPorId).toBe(idEncargada);
      for (const pago of await pagosDe([factura.id])) {
        expect(pago).toMatchObject({
          confirmado: true,
          confirmadoPorId: idEncargada,
          cuadreId: cuadre.id,
        });
      }
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('98999.7');
    });

    it('suma 0,1 + 0,2 como 0,3 exacto y la diferencia queda en 0', async function () {
      const factura = await crearFactura({ saldo: 1000 });
      await crearPago(factura.id, { monto: '0.1' });
      await crearPago(factura.id, { monto: '0.2' });

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 0.3,
      }).expect(201);

      expect(respuesta.body).toMatchObject({ montoEsperado: 0.3, diferencia: 0 });
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('999.7');
    });

    it('descuenta de cada factura la suma de sus pagos y marca pagada la que llega a 0', async function () {
      const completa = await crearFactura({ saldo: '25000.5' });
      const parcial = await crearFactura({ saldo: 80000 });
      await crearPago(completa.id, { monto: '20000.25' });
      await crearPago(completa.id, { monto: '5000.25' });
      await crearPago(parcial.id, { monto: 30000 });

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 55000.5,
      }).expect(201);

      expect((respuesta.body as CuadreRegistrado).facturas).toEqual([
        { numero: completa.numero, saldo: 0, estado: 'pagada' },
        { numero: parcial.numero, saldo: 50000, estado: 'pendiente' },
      ]);
      expect(await leerFactura(completa.id)).toMatchObject({ estado: 'pagada' });
      expect((await leerFactura(completa.id)).saldo.toString()).toBe('0');
      expect(await leerFactura(parcial.id)).toMatchObject({ estado: 'pendiente' });
      expect((await leerFactura(parcial.id)).saldo.toString()).toBe('50000');
    });

    it('solo toma el efectivo pendiente de ese repartidor y no toca otros pagos', async function () {
      const otro = await crearUsuarioPrueba('010', 'distribuidor');
      const factura = await crearFactura({ saldo: 100000 });
      const propio = await crearPago(factura.id, { monto: 10000 });
      const transferencia = await crearPago(factura.id, { monto: 20000, medio: 'transferencia' });
      const confirmado = await crearPago(factura.id, { monto: 5000, confirmado: true });
      const deOtro = await crearPago(factura.id, { monto: 7000 }, otro.id);
      const intactos = await prisma.pago.findMany({
        where: { id: { in: [transferencia.id, confirmado.id, deOtro.id] } },
        orderBy: { id: 'asc' },
      });

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 10000,
      }).expect(201);

      expect(respuesta.body).toMatchObject({ montoEsperado: 10000, cantidadPagos: 1 });
      expect(
        await prisma.pago.findMany({
          where: { id: { in: [transferencia.id, confirmado.id, deOtro.id] } },
          orderBy: { id: 'asc' },
        }),
      ).toEqual(intactos);
      expect((await prisma.pago.findUniqueOrThrow({ where: { id: propio.id } })).confirmado).toBe(
        true,
      );
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('90000');
    });
  });

  describe('diferencias', function () {
    it.each([
      ['faltante', 9500.25, -499.75, '-499.75'],
      ['sobrante', 10200.1, 200.1, '200.1'],
      ['entrega en cero', 0, -10000, '-10000'],
    ])(
      'un %s queda en la diferencia y la factura descuenta todo el esperado',
      async function (_caso, entregado, diferencia, diferenciaGuardada) {
        const factura = await crearFactura({ saldo: 50000 });
        await crearPago(factura.id, { monto: 10000 });

        const respuesta = await registrar({
          repartidorId: repartidor.id,
          montoEntregado: entregado,
        }).expect(201);

        expect(respuesta.body).toMatchObject({
          montoEsperado: 10000,
          montoEntregado: entregado,
          diferencia,
        });
        const [cuadre] = await cuadresDe(repartidor.id);
        expect(cuadre.diferencia.toString()).toBe(diferenciaGuardada);
        expect((await leerFactura(factura.id)).saldo.toString()).toBe('40000');
        expect(await prisma.pago.count({ where: { factura: { id: factura.id } } })).toBe(1);
      },
    );
  });

  describe('sin efectivo y rollback ante inconsistencias', function () {
    it('sin efectivo pendiente responde 409 sin crear cuadre', async function () {
      const factura = await crearFactura();
      await crearPago(factura.id, { medio: 'transferencia' });
      await crearPago(factura.id, { confirmado: true });
      const antes = await foto([factura.id]);

      const respuesta = await registrar({ repartidorId: repartidor.id, montoEntregado: 0 }).expect(
        409,
      );

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_EFECTIVO);
      expect(await foto([factura.id])).toEqual(antes);
    });

    it('un repartidor inexistente responde el mismo 409', async function () {
      const respuesta = await registrar({ repartidorId: 2147483647, montoEntregado: 0 }).expect(
        409,
      );

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_EFECTIVO);
    });

    it('si la factura se anula durante el registro responde 409 y no modifica nada', async function () {
      const sana = await crearFactura({ saldo: 50000 });
      const porAnular = await crearFactura({ saldo: 50000 });
      await crearPago(sana.id, { monto: 10000 });
      await crearPago(porAnular.id, { monto: 5000 });
      const repositorio = app.get(FinanzasRepository, { strict: false });
      const original = repositorio.listarPagosPorCuadrar.bind(repositorio);
      jest
        .spyOn(repositorio, 'listarPagosPorCuadrar')
        .mockImplementation(async function (tx, repartidorId) {
          const resultado = await original(tx, repartidorId);
          await prisma.factura.update({
            where: { id: porAnular.id },
            data: { estado: 'anulada' },
          });
          return resultado;
        });
      const antesDeAnular = await foto([sana.id, porAnular.id]);

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 15000,
      }).expect(409);

      expect(mensaje(respuesta)).toBe(
        `La factura #${porAnular.numero} está anulada y tiene efectivo pendiente; revísala antes de cuadrar`,
      );
      const despues = await foto([sana.id, porAnular.id]);
      expect(despues.pagos).toEqual(antesDeAnular.pagos);
      expect(despues.cuadres).toBe(antesDeAnular.cuadres);
      expect(despues.facturas[0]).toEqual(antesDeAnular.facturas[0]);
      expect(despues.facturas[1]).toMatchObject({
        estado: 'anulada',
        saldo: antesDeAnular.facturas[1].saldo,
      });
    });

    it.each([
      ['un crédito posterior dejó el saldo por debajo', { saldo: '14999.99' }],
      ['la factura ya quedó pagada', { saldo: 0, estado: 'pagada' as const }],
    ])('si %s responde 409 y no modifica nada', async function (_caso, datos) {
      const sana = await crearFactura({ saldo: 50000 });
      const corta = await crearFactura(datos);
      await crearPago(sana.id, { monto: 10000 });
      await crearPago(corta.id, { monto: 10000 });
      await crearPago(corta.id, { monto: 5000 });
      const antes = await foto([sana.id, corta.id]);

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 25000,
      }).expect(409);

      expect(mensaje(respuesta)).toMatch(
        new RegExp(
          `^El saldo de la factura #${corta.numero} \\(.+\\) no cubre el efectivo por cuadrar \\(.+15\\.000\\)$`,
        ),
      );
      expect(await foto([sana.id, corta.id])).toEqual(antes);
    });
  });

  describe('pagos de facturas anuladas', function () {
    it('cuadra los pagos válidos y deja fuera los de facturas anuladas sin tocar esa factura', async function () {
      const sana = await crearFactura({ saldo: 50000 });
      const otraSana = await crearFactura({ saldo: 20000 });
      const anulada = await crearFactura({ saldo: 50000, estado: 'anulada' });
      const valido = await crearPago(sana.id, { monto: '10000.25' });
      const otroValido = await crearPago(otraSana.id, { monto: 20000 });
      const excepcion = await crearPago(anulada.id, { monto: 5000 });
      const facturaAnuladaAntes = await prisma.factura.findUniqueOrThrow({
        where: { id: anulada.id },
      });
      const excepcionAntes = await prisma.pago.findUniqueOrThrow({ where: { id: excepcion.id } });

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 30000,
      }).expect(201);

      const cuerpo = respuesta.body as CuadreRegistrado;
      expect(cuerpo).toMatchObject({
        montoEsperado: 30000.25,
        montoEntregado: 30000,
        diferencia: -0.25,
        cantidadPagos: 2,
      });
      expect(
        cuerpo.facturas.map(function (factura) {
          return factura.numero;
        }),
      ).toEqual([sana.numero, otraSana.numero]);
      const [cuadre] = await cuadresDe(repartidor.id);
      expect(cuadre.montoEsperado.toString()).toBe('30000.25');
      for (const id of [valido.id, otroValido.id]) {
        expect(await prisma.pago.findUniqueOrThrow({ where: { id } })).toMatchObject({
          confirmado: true,
          cuadreId: cuadre.id,
        });
      }
      expect(await prisma.pago.findUniqueOrThrow({ where: { id: excepcion.id } })).toEqual(
        excepcionAntes,
      );
      expect(await prisma.factura.findUniqueOrThrow({ where: { id: anulada.id } })).toEqual(
        facturaAnuladaAntes,
      );
      expect(await leerFactura(otraSana.id)).toMatchObject({ estado: 'pagada' });
    });

    it('si solo quedan pagos de facturas anuladas no registra un cuadre vacío y los conserva', async function () {
      const anulada = await crearFactura({ saldo: 50000, estado: 'anulada' });
      await crearPago(anulada.id, { monto: 5000 });
      await crearPago(anulada.id, { monto: 3000 });
      const antes = await foto([anulada.id]);

      const respuesta = await registrar({
        repartidorId: repartidor.id,
        montoEntregado: 8000,
      }).expect(409);

      expect(mensaje(respuesta)).toBe(
        'Esta persona solo tiene efectivo de facturas anuladas, que requiere revisión manual',
      );
      expect(await foto([anulada.id])).toEqual(antes);
      expect(await cuadresDe(repartidor.id)).toEqual([]);
      await cargarExcepcionesHistoricas(prisma);
      const enRevision = await request(app.getHttpServer())
        .get('/api/finanzas/cuadres/efectivo-en-revision')
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .expect(200);
      expect(
        (enRevision.body as { pagos: { recibidoPor: { id: number } }[] }).pagos.filter(
          function (pago) {
            return pago.recibidoPor.id === repartidor.id;
          },
        ),
      ).toHaveLength(2);
    });

    it('los pagos de facturas anuladas siguen en revisión después del cuadre de los válidos', async function () {
      const sana = await crearFactura({ saldo: 50000 });
      const anulada = await crearFactura({ saldo: 50000, estado: 'anulada' });
      await crearPago(sana.id, { monto: 10000 });
      const excepcion = await crearPago(anulada.id, { monto: 5000 });

      await registrar({ repartidorId: repartidor.id, montoEntregado: 10000 }).expect(201);
      const segundo = await registrar({ repartidorId: repartidor.id, montoEntregado: 0 }).expect(
        409,
      );

      expect(mensaje(segundo)).toBe(
        'Esta persona solo tiene efectivo de facturas anuladas, que requiere revisión manual',
      );
      expect(await prisma.pago.findUniqueOrThrow({ where: { id: excepcion.id } })).toMatchObject({
        confirmado: false,
        cuadreId: null,
      });
      expect(await cuadresDe(repartidor.id)).toHaveLength(1);
    });
  });

  describe('concurrencia', function () {
    it('dos cuadres simultáneos del mismo repartidor: solo uno confirma y crea el cuadre', async function () {
      const factura = await crearFactura({ saldo: 50000 });
      await crearPago(factura.id, { monto: 10000 });
      await crearPago(factura.id, { monto: 5000 });
      demorarListaDePagos();

      const respuestas = await Promise.all([
        registrar({ repartidorId: repartidor.id, montoEntregado: 15000 }),
        registrar({ repartidorId: repartidor.id, montoEntregado: 15000 }, tokenDueno),
      ]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([201, 409]);
      const cuadres = await cuadresDe(repartidor.id);
      expect(cuadres).toHaveLength(1);
      for (const pago of await pagosDe([factura.id])) {
        expect(pago.cuadreId).toBe(cuadres[0].id);
      }
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('35000');
    });

    it('cuadres simultáneos de dos repartidores con pagos en la misma factura descuentan ambos', async function () {
      const otro = await crearUsuarioPrueba('020', 'distribuidor');
      const factura = await crearFactura({ saldo: 30000 });
      await crearPago(factura.id, { monto: 10000 });
      await crearPago(factura.id, { monto: 20000 }, otro.id);
      demorarListaDePagos();

      const respuestas = await Promise.all([
        registrar({ repartidorId: repartidor.id, montoEntregado: 10000 }),
        registrar({ repartidorId: otro.id, montoEntregado: 20000 }),
      ]);

      expect(
        respuestas.map(function (respuesta) {
          return respuesta.status;
        }),
      ).toEqual([201, 201]);
      const despues = await leerFactura(factura.id);
      expect(despues.saldo.toString()).toBe('0');
      expect(despues.estado).toBe('pagada');
    });

    it('un cuadre y una confirmación de transferencia simultáneos nunca dejan saldo negativo', async function () {
      const factura = await crearFactura({ saldo: 30000 });
      await crearPago(factura.id, { monto: 20000 });
      const transferencia = await crearPago(factura.id, { monto: 20000, medio: 'transferencia' });
      demorarListaDePagos();

      const [cuadre, confirmacion] = await Promise.all([
        registrar({ repartidorId: repartidor.id, montoEntregado: 20000 }),
        request(app.getHttpServer())
          .post(`/api/finanzas/pagos/${transferencia.id}/confirmar`)
          .set('Authorization', `Bearer ${tokenDueno}`),
      ]);

      const exitos = [cuadre.status === 201, confirmacion.status === 200].filter(Boolean);
      expect(exitos).toHaveLength(1);
      expect(cuadre.status === 409 || confirmacion.status === 409).toBe(true);
      const despues = await leerFactura(factura.id);
      expect(despues.saldo.toString()).toBe('10000');
      expect(despues.saldo.isNegative()).toBe(false);
    });
  });
});
