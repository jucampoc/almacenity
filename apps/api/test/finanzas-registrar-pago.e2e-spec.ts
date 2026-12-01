import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type {
  EstadoFactura,
  EstadoPedido,
  Permiso,
  RespuestaInicioSesion,
  RespuestaRegistrarPago,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { FinanzasRepository } from './../src/finanzas/finanzas.repository';
import { limpiarExcepciones } from './excepciones-prueba';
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
const CONTRASENA_PRUEBA = 'clave-pagos-1';
const PREFIJO_TELEFONO = '3990019';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_NO_COBRABLE = 'La factura no existe o no está entre tus cobros';
const MENSAJES = {
  montoObligatorio: 'El monto es obligatorio',
  montoNumero: 'El monto debe ser un número con máximo 2 decimales',
  montoPositivo: 'El monto debe ser mayor que 0',
  medioObligatorio: 'El medio de pago es obligatorio',
  medioValido: 'El medio de pago debe ser efectivo o transferencia',
  claveObligatoria: 'La clave de idempotencia es obligatoria',
  claveFormato: 'La clave de idempotencia debe ser un UUID v4',
};
const MENSAJE_CLAVE_REUTILIZADA =
  'La clave de idempotencia ya se usó en otro pago con datos distintos';

interface DatosFactura {
  repartidorId: number | null;
  estadoPedido?: EstadoPedido;
  estadoFactura?: EstadoFactura;
  total?: string | number;
  saldo?: string | number;
  pagos?: { monto: string | number; confirmado: boolean }[];
}

describe('Registro de pagos del repartidor (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEmpacador: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let repartidor: { id: number; token: string };
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function registrar(numero: number | string, cuerpo: object, token = repartidor.token) {
    return request(app.getHttpServer())
      .post(`/api/finanzas/facturas/${numero}/pagos`)
      .set('Authorization', `Bearer ${token}`)
      .send({ claveIdempotencia: randomUUID(), ...cuerpo });
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Pagos e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearFactura(datos: DatosFactura) {
    const total = datos.total ?? 100000;
    const estadoPedido = datos.estadoPedido ?? 'entregado';
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: estadoPedido,
        distribuidorId: datos.repartidorId,
        total,
        fechaEntrega: estadoPedido === 'entregado' ? new Date() : null,
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    const factura = await prisma.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total,
        saldo: datos.saldo ?? total,
        estado: datos.estadoFactura ?? 'pendiente',
      },
    });
    for (const pago of datos.pagos ?? []) {
      await prisma.pago.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          facturaId: factura.id,
          monto: pago.monto,
          medio: pago.confirmado ? 'efectivo' : 'transferencia',
          recibidoPorId: datos.repartidorId ?? idEncargada,
          confirmado: pago.confirmado,
          confirmadoPorId: pago.confirmado ? idEncargada : null,
        },
      });
    }
    return factura;
  }

  function leerFactura(id: number) {
    return prisma.factura.findUniqueOrThrow({
      where: { id },
      select: { saldo: true, estado: true, actualizadoEn: true },
    });
  }

  function pagosDe(facturaId: number) {
    return prisma.pago.findMany({ where: { facturaId }, orderBy: { id: 'asc' } });
  }

  async function cobradoYPendiente(facturaId: number, saldoInicial: number) {
    const saldo = (await leerFactura(facturaId)).saldo.toNumber();
    return saldoInicial - saldo + Number(await sumaPendiente(facturaId));
  }

  async function sumaPendiente(facturaId: number) {
    const resultado = await prisma.pago.aggregate({
      where: { facturaId, confirmado: false },
      _sum: { monto: true },
    });
    return resultado._sum.monto?.toString() ?? '0';
  }

  function demorarSumaDePendientes() {
    const repositorio = app.get(FinanzasRepository, { strict: false });
    const original = repositorio.sumarPagosPendientes.bind(repositorio);
    return jest
      .spyOn(repositorio, 'sumarPagosPendientes')
      .mockImplementation(async function (tx, facturaId) {
        const resultado = await original(tx, facturaId);
        await new Promise(function (resolver) {
          setTimeout(resolver, 150);
        });
        return resultado;
      });
  }

  async function limpiar() {
    const ids = [...pedidos];
    await limpiarExcepciones();
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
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
    tokenEmpacador = await entrar('3000000002');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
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

  describe('medios de pago', function () {
    it('registra una transferencia como pendiente, recibida por el repartidor', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });

      const respuesta = await registrar(factura.numero, {
        monto: 25000,
        medio: 'transferencia',
      }).expect(201);

      const cuerpo = respuesta.body as RespuestaRegistrarPago;
      const [pago] = await pagosDe(factura.id);
      expect(cuerpo.pago).toEqual({
        id: pago.id,
        monto: 25000,
        medio: 'transferencia',
        confirmado: false,
        fecha: pago.fecha.toISOString(),
        motivo: null,
      });
      expect(pago).toMatchObject({
        medio: 'transferencia',
        recibidoPorId: repartidor.id,
        confirmado: false,
        confirmadoPorId: null,
        cuadreId: null,
        origen: 'persona',
      });
      expect(pago.monto.toString()).toBe('25000');
      expect(pago.claveIdempotencia).toMatch(/^[0-9a-f-]{36}$/);
      expect(cuerpo.factura).toMatchObject({
        numero: factura.numero,
        saldo: 100000,
        pagosPendientes: 25000,
        disponible: 75000,
      });
    });

    it('registra el efectivo confirmado por el repartidor que lo recibe, sin cuadre, y descuenta el saldo', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });

      const respuesta = await registrar(factura.numero, { monto: 25000, medio: 'efectivo' }).expect(
        201,
      );

      const cuerpo = respuesta.body as RespuestaRegistrarPago;
      const [pago] = await pagosDe(factura.id);
      expect(cuerpo.pago).toEqual({
        id: pago.id,
        monto: 25000,
        medio: 'efectivo',
        confirmado: true,
        fecha: pago.fecha.toISOString(),
        motivo: null,
      });
      expect(pago).toMatchObject({
        medio: 'efectivo',
        recibidoPorId: repartidor.id,
        confirmado: true,
        confirmadoPorId: repartidor.id,
        cuadreId: null,
        origen: 'persona',
      });
      expect(cuerpo.factura).toMatchObject({
        numero: factura.numero,
        saldo: 75000,
        pagosPendientes: 0,
        disponible: 75000,
      });
      expect(await leerFactura(factura.id)).toMatchObject({ estado: 'pendiente' });
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('75000');
    });
  });

  describe('saldo', function () {
    it('la transferencia no cambia el saldo, el estado ni la fecha de actualización; el efectivo descuenta su monto una vez', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id, saldo: 80000 });
      const antes = await leerFactura(factura.id);

      await registrar(factura.numero, { monto: 50000, medio: 'transferencia' }).expect(201);
      expect(await leerFactura(factura.id)).toEqual(antes);

      await registrar(factura.numero, { monto: 29999.5, medio: 'efectivo' }).expect(201);

      const despues = await leerFactura(factura.id);
      expect(despues.saldo.toString()).toBe('50000.5');
      expect(despues.estado).toBe('pendiente');
      expect(await sumaPendiente(factura.id)).toBe('50000');
    });

    it('el efectivo que cubre todo el saldo deja la factura pagada con saldo 0', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id, saldo: '45000.25' });

      const respuesta = await registrar(factura.numero, {
        monto: 45000.25,
        medio: 'efectivo',
      }).expect(201);

      expect((respuesta.body as RespuestaRegistrarPago).factura).toMatchObject({
        saldo: 0,
        disponible: 0,
      });
      const despues = await leerFactura(factura.id);
      expect(despues.saldo.toString()).toBe('0');
      expect(despues.estado).toBe('pagada');
      await registrar(factura.numero, { monto: 1, medio: 'efectivo' }).expect(404);
    });
  });

  describe('pagos pendientes y límite', function () {
    it('acepta exactamente lo disponible considerando los pendientes y rechaza un centavo más', async function () {
      const factura = await crearFactura({
        repartidorId: repartidor.id,
        total: 100000,
        saldo: '1000.10',
        pagos: [
          { monto: 99000, confirmado: true },
          { monto: '500.05', confirmado: false },
        ],
      });

      const exceso = await registrar(factura.numero, { monto: 500.06, medio: 'efectivo' }).expect(
        409,
      );
      expect(mensaje(exceso)).toBe(
        'El pago supera lo que falta por cobrar de la factura ($\u00a0500,05)',
      );

      const exacto = await registrar(factura.numero, { monto: 500.05, medio: 'efectivo' }).expect(
        201,
      );
      expect((exacto.body as RespuestaRegistrarPago).factura).toMatchObject({
        saldo: 500.05,
        pagosPendientes: 500.05,
        disponible: 0,
      });

      const otro = await registrar(factura.numero, { monto: 0.01, medio: 'transferencia' }).expect(
        409,
      );
      expect(mensaje(otro)).toBe('El pago supera lo que falta por cobrar de la factura ($\u00a00)');
      expect(await sumaPendiente(factura.id)).toBe('500.05');
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('500.05');
      expect(await pagosDe(factura.id)).toHaveLength(3);
    });

    it('los pagos confirmados no cuentan contra el límite porque ya están descontados del saldo', async function () {
      const factura = await crearFactura({
        repartidorId: repartidor.id,
        total: 100000,
        saldo: 40000,
        pagos: [{ monto: 60000, confirmado: true }],
      });

      await registrar(factura.numero, { monto: 40000, medio: 'efectivo' }).expect(201);
    });

    it('rechaza el pago cuando los pendientes ya cubren el saldo, sin crear el registro', async function () {
      const factura = await crearFactura({
        repartidorId: repartidor.id,
        saldo: 50000,
        pagos: [{ monto: 50000, confirmado: false }],
      });

      await registrar(factura.numero, { monto: 1, medio: 'efectivo' }).expect(409);

      expect(await pagosDe(factura.id)).toHaveLength(1);
    });

    it('conserva los decimales exactos del monto', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });

      await registrar(factura.numero, { monto: 1234.56, medio: 'efectivo' }).expect(201);
      await registrar(factura.numero, { monto: 0.1, medio: 'efectivo' }).expect(201);
      await registrar(factura.numero, { monto: 0.2, medio: 'efectivo' }).expect(201);

      expect(
        (await pagosDe(factura.id)).map(function (pago) {
          return pago.monto.toString();
        }),
      ).toEqual(['1234.56', '0.1', '0.2']);
      expect(await sumaPendiente(factura.id)).toBe('0');
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('98765.14');
    });
  });

  describe('validación', function () {
    it.each([
      ['sin monto', { medio: 'efectivo' }, MENSAJES.montoObligatorio],
      ['monto nulo', { monto: null, medio: 'efectivo' }, MENSAJES.montoObligatorio],
      ['monto en texto', { monto: '1000', medio: 'efectivo' }, MENSAJES.montoNumero],
      ['monto con tres decimales', { monto: 10.005, medio: 'efectivo' }, MENSAJES.montoNumero],
      ['monto cero', { monto: 0, medio: 'efectivo' }, MENSAJES.montoPositivo],
      ['monto negativo', { monto: -500, medio: 'efectivo' }, MENSAJES.montoPositivo],
      ['sin medio', { monto: 1000 }, MENSAJES.medioObligatorio],
      ['medio desconocido', { monto: 1000, medio: 'tarjeta' }, MENSAJES.medioValido],
      ['medio en mayúsculas', { monto: 1000, medio: 'EFECTIVO' }, MENSAJES.medioValido],
      [
        'sin clave de idempotencia',
        { monto: 1000, medio: 'efectivo', claveIdempotencia: undefined },
        MENSAJES.claveObligatoria,
      ],
      [
        'clave que no es UUID v4',
        { monto: 1000, medio: 'efectivo', claveIdempotencia: 'pago-1' },
        MENSAJES.claveFormato,
      ],
    ])('rechaza %s con 400 sin crear pagos', async function (_caso, cuerpo, esperado) {
      const factura = await crearFactura({ repartidorId: repartidor.id });

      const respuesta = await registrar(factura.numero, cuerpo).expect(400);

      expect(mensaje(respuesta)).toEqual([esperado]);
      expect(await pagosDe(factura.id)).toEqual([]);
    });

    it.each([
      ['confirmado', { confirmado: true }],
      ['recibidoPorId', { recibidoPorId: 1 }],
      ['cuadreId', { cuadreId: 1 }],
      ['origen', { origen: 'bot' }],
    ])('rechaza el campo extra %s', async function (_campo, extra) {
      const factura = await crearFactura({ repartidorId: repartidor.id });

      await registrar(factura.numero, { monto: 1000, medio: 'efectivo', ...extra }).expect(400);

      expect(await pagosDe(factura.id)).toEqual([]);
    });

    it('un número de factura no entero responde 400', async function () {
      await registrar('abc', { monto: 1000, medio: 'efectivo' }).expect(400);
    });
  });

  describe('alcance y privacidad', function () {
    it.each([
      ['de otro repartidor', 'ajena'],
      ['sin repartidor', 'sin_repartidor'],
      ['de un pedido en reparto', 'en_reparto'],
      ['de un pedido empacado', 'empacado'],
      ['anulada', 'anulada'],
      ['pagada', 'pagada'],
    ])(
      'una factura %s responde 404 genérico sin datos y sin crear pagos',
      async function (_caso, tipo) {
        const otro = await crearUsuarioPrueba('200', 'distribuidor');
        const datos: Record<string, DatosFactura> = {
          ajena: { repartidorId: otro.id, total: '87654.32' },
          sin_repartidor: { repartidorId: null, total: '87654.32' },
          en_reparto: {
            repartidorId: repartidor.id,
            estadoPedido: 'en_reparto',
            total: '87654.32',
          },
          empacado: { repartidorId: repartidor.id, estadoPedido: 'empacado', total: '87654.32' },
          anulada: { repartidorId: repartidor.id, estadoFactura: 'anulada', total: '87654.32' },
          pagada: {
            repartidorId: repartidor.id,
            estadoFactura: 'pagada',
            total: '87654.32',
            saldo: 0,
          },
        };
        const factura = await crearFactura(datos[tipo]);
        const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });

        const respuesta = await registrar(factura.numero, {
          monto: 1000,
          medio: 'efectivo',
        }).expect(404);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_COBRABLE);
        expect(Object.keys(respuesta.body as object).sort()).toEqual([
          'error',
          'message',
          'statusCode',
        ]);
        expect(respuesta.text).not.toContain(cliente.nombre);
        expect(respuesta.text).not.toContain('87654');
        expect(await pagosDe(factura.id)).toEqual([]);
      },
    );

    it.each([2147483647, 2147483648])(
      'una factura inexistente (%s) responde el mismo 404',
      async function (numero) {
        const respuesta = await registrar(numero, { monto: 1000, medio: 'efectivo' }).expect(404);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_COBRABLE);
      },
    );

    it('la respuesta exitosa no incluye teléfono, dirección, costos ni datos internos', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });

      const respuesta = await registrar(factura.numero, { monto: 1000, medio: 'efectivo' }).expect(
        201,
      );

      expect(Object.keys(respuesta.body as object).sort()).toEqual(['factura', 'pago']);
      expect(Object.keys((respuesta.body as RespuestaRegistrarPago).pago).sort()).toEqual([
        'confirmado',
        'fecha',
        'id',
        'medio',
        'monto',
        'motivo',
      ]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(respuesta.body, /telefono|direccion|recibido|cuadre|origen|estado/i),
      ).toEqual([]);
    });
  });

  describe('permisos', function () {
    it.each([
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
    ])('el %s sin permisos de cobro recibe 403 sin crear pagos', async function (_rol, token) {
      const factura = await crearFactura({ repartidorId: repartidor.id });

      const respuesta = await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo' },
        token(),
      ).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      expect(await pagosDe(factura.id)).toEqual([]);
    });

    it('sin sesión responde 401', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });

      await request(app.getHttpServer())
        .post(`/api/finanzas/facturas/${factura.numero}/pagos`)
        .send({ monto: 1000, medio: 'efectivo' })
        .expect(401);
    });

    it('quitar cobros.registrar al repartidor le impide registrar', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      await ajustarPermiso(repartidor.id, 'cobros.registrar', 'quitado');

      await registrar(factura.numero, { monto: 1000, medio: 'efectivo' }).expect(403);

      expect(await pagosDe(factura.id)).toEqual([]);
    });

    it('con cobros.registrar concedido y sin cobros.registrar_todos, otro usuario solo cobra lo que él entregó', async function () {
      const encargada = await crearUsuarioPrueba('300', 'encargada');
      await ajustarPermiso(encargada.id, 'cobros.registrar', 'concedido');
      await ajustarPermiso(encargada.id, 'cobros.registrar_todos', 'quitado');
      const ajena = await crearFactura({ repartidorId: repartidor.id });

      await registrar(ajena.numero, { monto: 1000, medio: 'efectivo' }, encargada.token).expect(
        404,
      );

      expect(await pagosDe(ajena.id)).toEqual([]);
    });
  });

  describe('idempotencia', function () {
    it('un reintento idéntico devuelve 200 con el mismo pago sin crear otro', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      const cuerpo = { monto: 25000.5, medio: 'transferencia', claveIdempotencia: randomUUID() };
      const primera = await registrar(factura.numero, cuerpo).expect(201);
      const antes = await leerFactura(factura.id);

      const segunda = await registrar(factura.numero, cuerpo).expect(200);

      expect(segunda.body).toEqual(primera.body);
      const pagos = await pagosDe(factura.id);
      expect(pagos).toHaveLength(1);
      expect(pagos[0].claveIdempotencia).toBe(cuerpo.claveIdempotencia);
      expect(await leerFactura(factura.id)).toEqual(antes);
    });

    it.each([
      ['una transferencia', 'transferencia', { saldo: 30000, pagosPendientes: 30000 }, '30000'],
      ['el efectivo', 'efectivo', { saldo: 0, pagosPendientes: 0 }, '0'],
    ])(
      'el reintento de %s no cuenta contra el límite aunque el pago original agote el saldo',
      async function (_caso, medio, esperado, saldo) {
        const factura = await crearFactura({ repartidorId: repartidor.id, saldo: 30000 });
        const cuerpo = { monto: 30000, medio, claveIdempotencia: randomUUID() };
        await registrar(factura.numero, cuerpo).expect(201);

        const reintento = await registrar(factura.numero, cuerpo).expect(200);

        expect((reintento.body as RespuestaRegistrarPago).factura).toMatchObject({
          ...esperado,
          disponible: 0,
        });
        expect(await pagosDe(factura.id)).toHaveLength(1);
        expect((await leerFactura(factura.id)).saldo.toString()).toBe(saldo);
      },
    );

    it('el reintento refleja el estado actual de la factura', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      const cuerpo = { monto: 10000, medio: 'efectivo', claveIdempotencia: randomUUID() };
      await registrar(factura.numero, cuerpo).expect(201);
      await registrar(factura.numero, { monto: 5000, medio: 'transferencia' }).expect(201);

      const reintento = await registrar(factura.numero, cuerpo).expect(200);

      expect((reintento.body as RespuestaRegistrarPago).pago.monto).toBe(10000);
      expect((reintento.body as RespuestaRegistrarPago).factura).toMatchObject({
        saldo: 90000,
        pagosPendientes: 5000,
        disponible: 85000,
      });
    });

    it.each([
      ['otro monto', { monto: 20001 }],
      ['otro medio', { medio: 'transferencia' }],
      ['un centavo de diferencia', { monto: 20000.01 }],
    ])(
      'reutilizar la clave con %s responde 409 sin crear ni cambiar pagos',
      async function (_caso, cambio) {
        const factura = await crearFactura({ repartidorId: repartidor.id });
        const cuerpo = { monto: 20000, medio: 'efectivo', claveIdempotencia: randomUUID() };
        await registrar(factura.numero, cuerpo).expect(201);
        const antes = await pagosDe(factura.id);

        const respuesta = await registrar(factura.numero, { ...cuerpo, ...cambio }).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_CLAVE_REUTILIZADA);
        expect(await pagosDe(factura.id)).toEqual(antes);
      },
    );

    it('reutilizar la clave en otra factura propia responde 409', async function () {
      const primera = await crearFactura({ repartidorId: repartidor.id });
      const segunda = await crearFactura({ repartidorId: repartidor.id });
      const cuerpo = { monto: 20000, medio: 'efectivo', claveIdempotencia: randomUUID() };
      await registrar(primera.numero, cuerpo).expect(201);

      const respuesta = await registrar(segunda.numero, cuerpo).expect(409);

      expect(mensaje(respuesta)).toBe(MENSAJE_CLAVE_REUTILIZADA);
      expect(await pagosDe(segunda.id)).toEqual([]);
    });

    it('otro usuario con la misma clave y los mismos datos recibe 409 sin ver el pago', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      const otro = await crearUsuarioPrueba('400', 'distribuidor');
      const cuerpo = { monto: 20000, medio: 'efectivo', claveIdempotencia: randomUUID() };
      const original = await registrar(factura.numero, cuerpo).expect(201);

      const respuesta = await registrar(factura.numero, cuerpo, otro.token).expect(409);

      expect(mensaje(respuesta)).toBe(MENSAJE_CLAVE_REUTILIZADA);
      expect(respuesta.text).not.toContain(
        String((original.body as RespuestaRegistrarPago).pago.id),
      );
      expect(await pagosDe(factura.id)).toHaveLength(1);
    });

    it('dos solicitudes simultáneas con la misma clave crean un solo pago', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      const cuerpo = { monto: 40000, medio: 'efectivo', claveIdempotencia: randomUUID() };
      demorarSumaDePendientes();

      const respuestas = await Promise.all([
        registrar(factura.numero, cuerpo),
        registrar(factura.numero, cuerpo),
      ]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 201]);
      expect(respuestas[0].body).toEqual(respuestas[1].body);
      expect(await pagosDe(factura.id)).toHaveLength(1);
      expect(await sumaPendiente(factura.id)).toBe('0');
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('60000');
    });

    it('dos solicitudes simultáneas con la misma clave que agotan el saldo responden 201 y 200, no 409', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id, saldo: 40000 });
      const cuerpo = { monto: 40000, medio: 'efectivo', claveIdempotencia: randomUUID() };
      demorarSumaDePendientes();

      const respuestas = await Promise.all([
        registrar(factura.numero, cuerpo),
        registrar(factura.numero, cuerpo),
      ]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 201]);
      expect(await pagosDe(factura.id)).toHaveLength(1);
      expect(await leerFactura(factura.id)).toMatchObject({ estado: 'pagada' });
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('0');
    });

    it('cinco solicitudes simultáneas con la misma clave crean un solo pago', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      const cuerpo = { monto: 1000, medio: 'transferencia', claveIdempotencia: randomUUID() };
      demorarSumaDePendientes();

      const respuestas = await Promise.all(
        Array.from({ length: 5 }, function () {
          return registrar(factura.numero, cuerpo);
        }),
      );

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 200, 200, 200, 201]);
      expect(await pagosDe(factura.id)).toHaveLength(1);
    });
  });

  describe('concurrencia', function () {
    it('cobros simultáneos nunca superan el saldo: solo pasan los que caben', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id, saldo: 100000 });
      const espia = demorarSumaDePendientes();

      const respuestas = await Promise.all(
        Array.from({ length: 5 }, function (_valor, indice) {
          return registrar(factura.numero, {
            monto: 30000,
            medio: indice % 2 === 0 ? 'efectivo' : 'transferencia',
          });
        }),
      );

      const estados = respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort();
      expect(estados).toEqual([201, 201, 201, 409, 409]);
      expect(await cobradoYPendiente(factura.id, 100000)).toBe(90000);
      expect(await pagosDe(factura.id)).toHaveLength(3);
      expect(espia).toHaveBeenCalledTimes(5);
    });

    it('dos cobros simultáneos que juntos superan el saldo dejan pasar solo uno', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id, saldo: 100000 });
      demorarSumaDePendientes();

      const respuestas = await Promise.all([
        registrar(factura.numero, { monto: 60000, medio: 'efectivo' }),
        registrar(factura.numero, { monto: 60000, medio: 'transferencia' }),
      ]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([201, 409]);
      expect(await cobradoYPendiente(factura.id, 100000)).toBe(60000);
    });
  });
});
