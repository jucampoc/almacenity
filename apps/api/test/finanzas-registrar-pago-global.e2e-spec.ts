import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type {
  CobroFactura,
  DetalleCuadre,
  EfectivoPendiente,
  EstadoFactura,
  EstadoPedido,
  PaginaCuadres,
  PaginaTransferenciasPendientes,
  Permiso,
  RepartidorConCuadres,
  RespuestaInicioSesion,
  RespuestaRegistrarPago,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { limpiarExcepciones } from './excepciones-prueba';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-cobro-global-1';
const PREFIJO_TELEFONO = '3990027';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_SIN_SALDO = 'La factura no existe, está anulada o no tiene saldo por cobrar';
const MENSAJE_NO_VIGENTE = 'La factura no existe o está anulada';
const MENSAJE_NO_COBRABLE = 'La factura no existe o no está entre tus cobros';

interface DatosFactura {
  repartidorId?: number | null;
  estadoPedido?: EstadoPedido;
  estadoFactura?: EstadoFactura;
  total?: string | number;
  saldo?: string | number;
}

interface Cuenta {
  id: number;
  token: string;
}

describe('Registro de cobros desde facturas por dueño, encargada y desarrollador (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let dueno: Cuenta;
  let encargada: Cuenta;
  let empacador: Cuenta;
  let cliente: Cuenta;
  let desarrollador: Cuenta;
  let repartidor: Cuenta;
  let idCliente: number;
  const pedidos = new Set<number>();
  const cuadres = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function cuentaSemilla(telefono: string): Promise<Cuenta> {
    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { telefono } });
    return { id: usuario.id, token: await entrar(telefono) };
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol): Promise<Cuenta> {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cobro global e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: dueno.id },
    });
  }

  function como(token: string, metodo: 'get' | 'post', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  function registrar(numero: number | string, cuerpo: object, token: string) {
    return como(token, 'post', `/api/finanzas/facturas/${numero}/pagos`).send({
      claveIdempotencia: randomUUID(),
      ...cuerpo,
    });
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  async function crearFactura(datos: DatosFactura = {}) {
    const total = datos.total ?? 100000;
    const estadoPedido = datos.estadoPedido ?? 'entregado';
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: encargada.id,
        estado: estadoPedido,
        distribuidorId: datos.repartidorId === undefined ? repartidor.id : datos.repartidorId,
        total,
        fechaEntrega: estadoPedido === 'entregado' ? new Date() : null,
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    return prisma.factura.create({
      data: {
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total,
        saldo: datos.saldo ?? total,
        estado: datos.estadoFactura ?? 'pendiente',
      },
    });
  }

  function pagosDe(facturaId: number) {
    return prisma.pago.findMany({ where: { facturaId }, orderBy: { id: 'asc' } });
  }

  async function saldoDe(facturaId: number) {
    const factura = await prisma.factura.findUniqueOrThrow({ where: { id: facturaId } });
    return factura.saldo.toString();
  }

  async function registrarCuadre(repartidorId: number, montoEntregado: number, token: string) {
    const respuesta = await como(token, 'post', '/api/finanzas/cuadres')
      .send({ repartidorId, montoEntregado })
      .expect(201);
    const id = (respuesta.body as { id: number }).id;
    cuadres.add(id);
    return respuesta.body as { id: number; montoEsperado: number; cantidadPagos: number };
  }

  async function limpiar() {
    const ids = [...pedidos];
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { id: { in: [...cuadres] } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    cuadres.clear();
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.usuarioPermiso.deleteMany({ where: { usuario } });
    await prisma.usuarioPermiso.deleteMany({
      where: { usuarioId: encargada?.id ?? 0, permiso: 'cobros.registrar_todos' },
    });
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
    dueno = await cuentaSemilla(process.env.SEMILLA_DUENO_TELEFONO as string);
    encargada = await cuentaSemilla('3000000001');
    empacador = await cuentaSemilla('3000000002');
    cliente = await cuentaSemilla('3000000004');
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    await limpiar();
  });

  beforeEach(async function () {
    repartidor = await crearUsuarioPrueba('100', 'distribuidor');
    desarrollador = await crearUsuarioPrueba('900', 'desarrollador');
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('quién puede registrar', function () {
    it.each([
      [
        'el dueño',
        function () {
          return dueno;
        },
      ],
      [
        'la encargada',
        function () {
          return encargada;
        },
      ],
      [
        'el desarrollador',
        function () {
          return desarrollador;
        },
      ],
    ])(
      '%s registra el cobro de una factura de otro repartidor, a su propio nombre y pendiente',
      async function (_caso, cuenta) {
        const factura = await crearFactura();

        const respuesta = await registrar(
          factura.numero,
          { monto: 30000, medio: 'efectivo' },
          cuenta().token,
        ).expect(201);

        const [pago] = await pagosDe(factura.id);
        expect(pago).toMatchObject({
          recibidoPorId: cuenta().id,
          medio: 'efectivo',
          confirmado: false,
          confirmadoPorId: null,
          cuadreId: null,
        });
        expect((respuesta.body as RespuestaRegistrarPago).factura).toMatchObject({
          numero: factura.numero,
          saldo: 100000,
          pagosPendientes: 30000,
          disponible: 70000,
        });
        expect(clavesConCosto(respuesta.body)).toEqual([]);
        expect(await saldoDe(factura.id)).toBe('100000');
      },
    );

    it.each([
      ['facturado', 'facturado'],
      ['empacado', 'empacado'],
      ['en reparto', 'en_reparto'],
    ] as const)(
      'la encargada también cobra facturas de pedidos %s o sin repartidor',
      async function (_caso, estadoPedido) {
        const factura = await crearFactura({ estadoPedido, repartidorId: null });

        await registrar(
          factura.numero,
          { monto: 1000, medio: 'transferencia' },
          encargada.token,
        ).expect(201);

        expect(await pagosDe(factura.id)).toHaveLength(1);
      },
    );

    it.each([
      [
        'el empacador',
        function () {
          return empacador.token;
        },
      ],
      [
        'el cliente',
        function () {
          return cliente.token;
        },
      ],
    ])('%s recibe 403 sin crear pagos', async function (_caso, token) {
      const factura = await crearFactura();

      const respuesta = await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo' },
        token(),
      ).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      expect(await pagosDe(factura.id)).toEqual([]);
      const consulta = await como(
        token(),
        'get',
        `/api/finanzas/facturas/${factura.numero}/cobro`,
      ).expect(403);
      expect(mensaje(consulta)).toBe(MENSAJE_SIN_PERMISO);
      expect(buscarClaves(consulta.body, /numero|saldo|pagos/i)).toEqual([]);
    });

    it('ver facturas y todos los cobros no basta: sin cobros.registrar_todos responde 403', async function () {
      await ajustarPermiso(encargada.id, 'cobros.registrar_todos', 'quitado');
      const consulta = await crearUsuarioPrueba('200', 'empacador');
      await ajustarPermiso(consulta.id, 'facturas.ver', 'concedido');
      await ajustarPermiso(consulta.id, 'cobros.ver_todos', 'concedido');
      const factura = await crearFactura();

      await registrar(factura.numero, { monto: 1000, medio: 'efectivo' }, encargada.token).expect(
        403,
      );
      await registrar(factura.numero, { monto: 1000, medio: 'efectivo' }, consulta.token).expect(
        403,
      );
      await como(encargada.token, 'get', `/api/finanzas/facturas/${factura.numero}/cobro`).expect(
        403,
      );

      expect(await pagosDe(factura.id)).toEqual([]);
    });

    it('conceder cobros.registrar_todos habilita el registro con el mismo token', async function () {
      const consulta = await crearUsuarioPrueba('201', 'empacador');
      const factura = await crearFactura();
      await registrar(factura.numero, { monto: 1000, medio: 'efectivo' }, consulta.token).expect(
        403,
      );

      await ajustarPermiso(consulta.id, 'cobros.registrar_todos', 'concedido');

      await registrar(factura.numero, { monto: 1000, medio: 'efectivo' }, consulta.token).expect(
        201,
      );
    });

    it('el repartidor sigue limitado a sus pedidos entregados', async function () {
      const otro = await crearUsuarioPrueba('300', 'distribuidor');
      const ajena = await crearFactura({ repartidorId: otro.id });
      const noEntregada = await crearFactura({ estadoPedido: 'en_reparto' });
      const propia = await crearFactura();

      for (const factura of [ajena, noEntregada]) {
        const respuesta = await registrar(
          factura.numero,
          { monto: 1000, medio: 'efectivo' },
          repartidor.token,
        ).expect(404);
        expect(mensaje(respuesta)).toBe(MENSAJE_NO_COBRABLE);
      }
      await registrar(propia.numero, { monto: 1000, medio: 'efectivo' }, repartidor.token).expect(
        201,
      );
    });

    it('el repartidor consulta el cobro solo de sus pedidos entregados', async function () {
      const otro = await crearUsuarioPrueba('300', 'distribuidor');
      const ajena = await crearFactura({ repartidorId: otro.id, total: 1234 });
      const noEntregada = await crearFactura({ estadoPedido: 'en_reparto', total: 1234 });
      const anulada = await crearFactura({ estadoFactura: 'anulada', total: 1234 });
      const propia = await crearFactura({ total: 5000 });
      await registrar(ajena.numero, { monto: 1000, medio: 'efectivo' }, dueno.token).expect(201);

      for (const factura of [ajena, noEntregada, anulada]) {
        const respuesta = await como(
          repartidor.token,
          'get',
          `/api/finanzas/facturas/${factura.numero}/cobro`,
        ).expect(404);
        expect(respuesta.body).toEqual({
          statusCode: 404,
          error: 'Not Found',
          message: MENSAJE_NO_COBRABLE,
        });
      }
      const respuesta = await como(
        repartidor.token,
        'get',
        `/api/finanzas/facturas/${propia.numero}/cobro`,
      ).expect(200);
      expect(respuesta.body).toMatchObject({ numero: propia.numero, total: 5000, pagos: [] });

      const ajenaParaGlobal = await como(
        encargada.token,
        'get',
        `/api/finanzas/facturas/${ajena.numero}/cobro`,
      ).expect(200);
      expect(ajenaParaGlobal.body).toMatchObject({ numero: ajena.numero, pagosPendientes: 1000 });
    });
  });

  describe('montos y saldo', function () {
    it('acepta un pago parcial y luego el saldo exacto considerando los pendientes, y rechaza un centavo más', async function () {
      const factura = await crearFactura({ total: '50000.50' });

      await registrar(factura.numero, { monto: 20000, medio: 'efectivo' }, dueno.token).expect(201);
      const exceso = await registrar(
        factura.numero,
        { monto: 30000.51, medio: 'transferencia' },
        encargada.token,
      ).expect(409);
      expect(mensaje(exceso)).toMatch(
        /^El pago supera lo que falta por cobrar de la factura \(\$\s30\.000,5\)$/,
      );
      await registrar(
        factura.numero,
        { monto: 30000.5, medio: 'transferencia' },
        encargada.token,
      ).expect(201);
      await registrar(factura.numero, { monto: 0.01, medio: 'efectivo' }, dueno.token).expect(409);

      expect(await pagosDe(factura.id)).toHaveLength(2);
      expect(await saldoDe(factura.id)).toBe('50000.5');
    });

    it.each([
      ['anulada', { estadoFactura: 'anulada' as const }],
      ['pagada', { estadoFactura: 'pagada' as const, saldo: 0 }],
    ])('una factura %s responde 404 sin crear pagos', async function (_caso, datos) {
      const factura = await crearFactura(datos);

      const respuesta = await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo' },
        dueno.token,
      ).expect(404);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_SALDO);
      expect(await pagosDe(factura.id)).toEqual([]);
    });

    it('una factura inexistente responde 404', async function () {
      const respuesta = await registrar(
        2147483647,
        { monto: 1000, medio: 'efectivo' },
        dueno.token,
      ).expect(404);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_SALDO);
    });
  });

  describe('idempotencia', function () {
    it('un reintento idéntico devuelve 200 con el mismo pago sin duplicarlo', async function () {
      const factura = await crearFactura();
      const cuerpo = { monto: 1000, medio: 'efectivo', claveIdempotencia: randomUUID() };

      const primero = await registrar(factura.numero, cuerpo, encargada.token).expect(201);
      const segundo = await registrar(factura.numero, cuerpo, encargada.token).expect(200);

      expect((segundo.body as RespuestaRegistrarPago).pago.id).toBe(
        (primero.body as RespuestaRegistrarPago).pago.id,
      );
      expect(await pagosDe(factura.id)).toHaveLength(1);
    });

    it('dos solicitudes simultáneas con la misma clave crean un solo pago', async function () {
      const factura = await crearFactura();
      const cuerpo = { monto: 1000, medio: 'transferencia', claveIdempotencia: randomUUID() };

      const respuestas = await Promise.all([
        registrar(factura.numero, cuerpo, dueno.token),
        registrar(factura.numero, cuerpo, dueno.token),
      ]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 201]);
      expect(await pagosDe(factura.id)).toHaveLength(1);
    });

    it('la misma clave usada por otra persona responde 409', async function () {
      const factura = await crearFactura();
      const cuerpo = { monto: 1000, medio: 'efectivo', claveIdempotencia: randomUUID() };
      await registrar(factura.numero, cuerpo, dueno.token).expect(201);

      await registrar(factura.numero, cuerpo, encargada.token).expect(409);

      expect(await pagosDe(factura.id)).toHaveLength(1);
    });
  });

  describe('nota del pago', function () {
    async function historial(numero: number) {
      const respuesta = await como(
        dueno.token,
        'get',
        `/api/finanzas/facturas/${numero}/cobro`,
      ).expect(200);
      return (respuesta.body as CobroFactura).pagos;
    }

    it('sin nota guarda null y el historial la muestra como null', async function () {
      const factura = await crearFactura();

      await registrar(factura.numero, { monto: 1000, medio: 'efectivo' }, encargada.token).expect(
        201,
      );

      const [pago] = await pagosDe(factura.id);
      expect(pago.nota).toBeNull();
      expect(await historial(factura.numero)).toEqual([
        expect.objectContaining({ id: pago.id, nota: null }),
      ]);
    });

    it('guarda la nota recortada en el pago y la muestra en el historial sin alterar el resto del pago', async function () {
      const factura = await crearFactura({ total: 50000 });
      const antes = new Date();

      const respuesta = await registrar(
        factura.numero,
        { monto: 20000, medio: 'transferencia', nota: '  Consignó desde Bancolombia \n' },
        encargada.token,
      ).expect(201);

      const [pago] = await pagosDe(factura.id);
      expect(pago).toMatchObject({
        nota: 'Consignó desde Bancolombia',
        recibidoPorId: encargada.id,
        confirmado: false,
        confirmadoPorId: null,
        cuadreId: null,
      });
      expect(pago.fecha.getTime()).toBeGreaterThanOrEqual(antes.getTime() - 1000);
      expect(await saldoDe(factura.id)).toBe('50000');
      expect((respuesta.body as RespuestaRegistrarPago).factura).toMatchObject({
        saldo: 50000,
        pagosPendientes: 20000,
        disponible: 30000,
      });
      expect(await historial(factura.numero)).toEqual([
        expect.objectContaining({
          id: pago.id,
          estado: 'pendiente',
          nota: 'Consignó desde Bancolombia',
        }),
      ]);
    });

    it('una nota vacía o solo con espacios se guarda como null', async function () {
      const factura = await crearFactura();

      await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo', nota: '' },
        dueno.token,
      ).expect(201);
      await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo', nota: '   \t ' },
        dueno.token,
      ).expect(201);
      await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo', nota: null },
        dueno.token,
      ).expect(201);

      expect(
        (await pagosDe(factura.id)).map(function (pago) {
          return pago.nota;
        }),
      ).toEqual([null, null, null]);
    });

    it('acepta 500 caracteres después de recortar y rechaza 501 o un valor que no es texto sin crear el pago', async function () {
      const factura = await crearFactura();

      const exceso = await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo', nota: 'a'.repeat(501) },
        dueno.token,
      ).expect(400);
      expect(mensaje(exceso)).toEqual(['La nota no puede tener más de 500 caracteres']);
      const noTexto = await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo', nota: 123 },
        dueno.token,
      ).expect(400);
      expect(mensaje(noTexto)).toEqual(['La nota debe ser un texto']);
      expect(await pagosDe(factura.id)).toEqual([]);

      await registrar(
        factura.numero,
        { monto: 1000, medio: 'efectivo', nota: `   ${'ñ'.repeat(500)}   ` },
        dueno.token,
      ).expect(201);
      const [pago] = await pagosDe(factura.id);
      expect(pago.nota).toBe('ñ'.repeat(500));
    });

    it.each([
      ['la misma nota', 'Pagó en efectivo', 'Pagó en efectivo'],
      ['la misma nota con otros espacios', 'Pagó en efectivo', '  Pagó en efectivo  '],
      ['sin nota omitida y con solo espacios', undefined, '   '],
    ])(
      'un reintento con %s devuelve 200 con el mismo pago',
      async function (_caso, primera, segunda) {
        const factura = await crearFactura();
        const base = { monto: 1000, medio: 'efectivo', claveIdempotencia: randomUUID() };

        const primero = await registrar(
          factura.numero,
          { ...base, nota: primera },
          encargada.token,
        ).expect(201);
        const segundo = await registrar(
          factura.numero,
          { ...base, nota: segunda },
          encargada.token,
        ).expect(200);

        expect((segundo.body as RespuestaRegistrarPago).pago).toEqual(
          (primero.body as RespuestaRegistrarPago).pago,
        );
        expect(await pagosDe(factura.id)).toHaveLength(1);
      },
    );

    it.each([
      ['otra nota', 'Pagó en efectivo', 'Pagó con transferencia'],
      ['una nota sobre un pago sin nota', undefined, 'Pagó en efectivo'],
      ['sin nota sobre un pago con nota', 'Pagó en efectivo', undefined],
    ])(
      'la misma clave con %s responde 409 sin crear otro pago ni cambiar la nota',
      async function (_caso, primera, segunda) {
        const factura = await crearFactura();
        const base = { monto: 1000, medio: 'efectivo', claveIdempotencia: randomUUID() };
        await registrar(factura.numero, { ...base, nota: primera }, encargada.token).expect(201);

        const conflicto = await registrar(
          factura.numero,
          { ...base, nota: segunda },
          encargada.token,
        ).expect(409);

        expect(mensaje(conflicto)).toBe(
          'La clave de idempotencia ya se usó en otro pago con datos distintos',
        );
        const pagos = await pagosDe(factura.id);
        expect(pagos).toHaveLength(1);
        expect(pagos[0].nota).toBe(primera ?? null);
      },
    );
  });

  describe('atribución y flujos posteriores', function () {
    it('el efectivo de la encargada queda pendiente a su nombre, separado del repartidor, y solo su cuadre lo concilia', async function () {
      const delRepartidor = await crearFactura();
      const deLaEncargada = await crearFactura();
      await registrar(
        delRepartidor.numero,
        { monto: 4000, medio: 'efectivo' },
        repartidor.token,
      ).expect(201);
      await registrar(
        deLaEncargada.numero,
        { monto: 7000, medio: 'efectivo' },
        encargada.token,
      ).expect(201);

      const pendiente = (
        await como(dueno.token, 'get', '/api/finanzas/cuadres/efectivo-pendiente').expect(200)
      ).body as EfectivoPendiente;
      const grupoDe = function (id: number) {
        return pendiente.repartidores.find(function (grupo) {
          return grupo.repartidor.id === id;
        });
      };
      expect(grupoDe(repartidor.id)).toMatchObject({ montoEsperado: 4000, cantidadPagos: 1 });
      expect(grupoDe(encargada.id)).toMatchObject({ montoEsperado: 7000, cantidadPagos: 1 });

      const cuadreRepartidor = await registrarCuadre(repartidor.id, 4000, dueno.token);
      expect(cuadreRepartidor).toMatchObject({ montoEsperado: 4000, cantidadPagos: 1 });
      expect(await saldoDe(delRepartidor.id)).toBe('96000');
      expect(await saldoDe(deLaEncargada.id)).toBe('100000');

      const cuadreEncargada = await registrarCuadre(encargada.id, 7000, dueno.token);
      expect(cuadreEncargada).toMatchObject({ montoEsperado: 7000, cantidadPagos: 1 });
      expect(await saldoDe(deLaEncargada.id)).toBe('93000');
      const [pago] = await pagosDe(deLaEncargada.id);
      expect(pago).toMatchObject({
        recibidoPorId: encargada.id,
        confirmado: true,
        confirmadoPorId: dueno.id,
        cuadreId: cuadreEncargada.id,
      });

      const historial = (
        await como(dueno.token, 'get', `/api/finanzas/cuadres?repartidorId=${encargada.id}`).expect(
          200,
        )
      ).body as PaginaCuadres;
      expect(
        historial.cuadres.map(function (cuadre) {
          return [cuadre.id, cuadre.repartidor.id, cuadre.recibidoPor.id];
        }),
      ).toContainEqual([cuadreEncargada.id, encargada.id, dueno.id]);
    });

    it('la transferencia del dueño queda pendiente de confirmación a su nombre y el saldo baja al confirmarla', async function () {
      const factura = await crearFactura();
      const respuesta = await registrar(
        factura.numero,
        { monto: 25000, medio: 'transferencia' },
        dueno.token,
      ).expect(201);
      const pagoId = (respuesta.body as RespuestaRegistrarPago).pago.id;

      const lista = (
        await como(
          encargada.token,
          'get',
          '/api/finanzas/cobros/transferencias-pendientes?porPagina=50',
        ).expect(200)
      ).body as PaginaTransferenciasPendientes;
      expect(
        lista.transferencias.find(function (transferencia) {
          return transferencia.id === pagoId;
        }),
      ).toMatchObject({ recibidoPor: { id: dueno.id }, monto: 25000 });
      const efectivo = (
        await como(dueno.token, 'get', '/api/finanzas/cuadres/efectivo-pendiente').expect(200)
      ).body as EfectivoPendiente;
      expect(
        efectivo.repartidores.some(function (grupo) {
          return grupo.repartidor.id === dueno.id;
        }),
      ).toBe(false);
      expect(await saldoDe(factura.id)).toBe('100000');

      await como(encargada.token, 'post', `/api/finanzas/pagos/${pagoId}/confirmar`).expect(200);

      expect(await saldoDe(factura.id)).toBe('75000');
    });
  });

  describe('cuadres por persona responsable', function () {
    it('cada cuadre toma solo el efectivo de su responsable, incluido el propio, y lo registra a nombre de quien cuadra', async function () {
      const facturas = {
        repartidor: await crearFactura(),
        encargada: await crearFactura(),
        dueno: await crearFactura(),
      };
      await registrar(
        facturas.repartidor.numero,
        { monto: 1000, medio: 'efectivo' },
        repartidor.token,
      ).expect(201);
      await registrar(
        facturas.encargada.numero,
        { monto: 2000, medio: 'efectivo' },
        encargada.token,
      ).expect(201);
      await registrar(
        facturas.dueno.numero,
        { monto: 3000, medio: 'efectivo' },
        dueno.token,
      ).expect(201);

      const deLaEncargada = await registrarCuadre(encargada.id, 2000, encargada.token);
      const delDueno = await registrarCuadre(dueno.id, 3000, dueno.token);
      const delRepartidor = await registrarCuadre(repartidor.id, 1000, encargada.token);

      for (const [cuadre, esperado, responsable, registro] of [
        [deLaEncargada, 2000, encargada, encargada],
        [delDueno, 3000, dueno, dueno],
        [delRepartidor, 1000, repartidor, encargada],
      ] as const) {
        expect(cuadre).toMatchObject({ montoEsperado: esperado, cantidadPagos: 1 });
        const detalle = (
          await como(dueno.token, 'get', `/api/finanzas/cuadres/${cuadre.id}`).expect(200)
        ).body as DetalleCuadre;
        expect(detalle.repartidor.id).toBe(responsable.id);
        expect(detalle.recibidoPor.id).toBe(registro.id);
        expect(
          detalle.pagos.map(function (pago) {
            return pago.recibidoPor.id;
          }),
        ).toEqual([responsable.id]);
      }
      expect(await saldoDe(facturas.repartidor.id)).toBe('99000');
      expect(await saldoDe(facturas.encargada.id)).toBe('98000');
      expect(await saldoDe(facturas.dueno.id)).toBe('97000');
    });

    it('cuadrar a una persona sin efectivo propio responde 409 aunque otras tengan efectivo pendiente', async function () {
      const factura = await crearFactura();
      await registrar(factura.numero, { monto: 2000, medio: 'efectivo' }, encargada.token).expect(
        201,
      );

      const respuesta = await como(dueno.token, 'post', '/api/finanzas/cuadres')
        .send({ repartidorId: repartidor.id, montoEntregado: 2000 })
        .expect(409);

      expect(mensaje(respuesta)).toBe('Esta persona no tiene efectivo pendiente de cuadre');
      const [pago] = await pagosDe(factura.id);
      expect(pago).toMatchObject({
        recibidoPorId: encargada.id,
        confirmado: false,
        cuadreId: null,
      });
      expect(await saldoDe(factura.id)).toBe('100000');
    });

    it('el filtro del historial lista y separa a repartidores, encargada y dueño como responsables', async function () {
      for (const cuenta of [repartidor, encargada, dueno]) {
        const factura = await crearFactura();
        await registrar(factura.numero, { monto: 500, medio: 'efectivo' }, cuenta.token).expect(
          201,
        );
        await registrarCuadre(cuenta.id, 500, dueno.token);
      }

      const responsables = (
        await como(encargada.token, 'get', '/api/finanzas/cuadres/repartidores').expect(200)
      ).body as RepartidorConCuadres[];
      const ids = responsables.map(function (persona) {
        return persona.id;
      });
      expect(ids).toEqual(expect.arrayContaining([repartidor.id, encargada.id, dueno.id]));
      for (const cuenta of [repartidor, encargada, dueno]) {
        const pagina = (
          await como(
            encargada.token,
            'get',
            `/api/finanzas/cuadres?repartidorId=${cuenta.id}`,
          ).expect(200)
        ).body as PaginaCuadres;
        expect(
          pagina.cuadres.every(function (cuadre) {
            return cuadre.repartidor.id === cuenta.id && cuadre.recibidoPor.id === dueno.id;
          }),
        ).toBe(true);
        expect(pagina.cuadres.length).toBeGreaterThan(0);
      }
    });
  });

  describe('consulta del cobro de una factura', function () {
    it('devuelve saldo, pendientes y disponible sin datos privados', async function () {
      const factura = await crearFactura({ total: 80000 });
      await registrar(factura.numero, { monto: 30000, medio: 'transferencia' }, dueno.token).expect(
        201,
      );

      const respuesta = await como(
        encargada.token,
        'get',
        `/api/finanzas/facturas/${factura.numero}/cobro`,
      ).expect(200);

      expect(respuesta.body as CobroFactura).toMatchObject({
        numero: factura.numero,
        total: 80000,
        saldo: 80000,
        pagosPendientes: 30000,
        disponible: 50000,
      });
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(buscarClaves(respuesta.body, /telefono|direccion|origen|clave|correo/i)).toEqual([]);
    });

    it('devuelve el historial con contenido mínimo, estados y el total abonado de los confirmados', async function () {
      const factura = await crearFactura({ total: '90000.75', saldo: '12345.67' });
      const cuadre = await prisma.cuadreEfectivo.create({
        data: {
          distribuidorId: repartidor.id,
          recibidoPorId: dueno.id,
          montoEsperado: '20000.25',
          montoEntregado: '20000.25',
          diferencia: 0,
        },
      });
      cuadres.add(cuadre.id);
      const base = { facturaId: factura.id };
      const pendiente = await prisma.pago.create({
        data: {
          ...base,
          monto: '15000.10',
          medio: 'transferencia',
          recibidoPorId: encargada.id,
          fecha: new Date('2026-11-03T15:00:00.000Z'),
        },
      });
      const cuadrado = await prisma.pago.create({
        data: {
          ...base,
          monto: '20000.25',
          medio: 'efectivo',
          recibidoPorId: repartidor.id,
          confirmado: true,
          confirmadoPorId: dueno.id,
          cuadreId: cuadre.id,
          fecha: new Date('2026-11-02T15:00:00.000Z'),
        },
      });
      const confirmado = await prisma.pago.create({
        data: {
          ...base,
          monto: '30000.40',
          medio: 'transferencia',
          recibidoPorId: dueno.id,
          confirmado: true,
          confirmadoPorId: encargada.id,
          fecha: new Date('2026-11-01T15:00:00.000Z'),
        },
      });
      const nombres = new Map(
        (
          await prisma.usuario.findMany({
            where: { id: { in: [dueno.id, encargada.id, repartidor.id] } },
          })
        ).map(function (usuario) {
          return [usuario.id, usuario.nombre];
        }),
      );

      const respuesta = await como(
        dueno.token,
        'get',
        `/api/finanzas/facturas/${factura.numero}/cobro`,
      ).expect(200);
      const cuerpo = respuesta.body as CobroFactura;

      expect(cuerpo.totalAbonado).toBe(50000.65);
      expect(cuerpo.totalAbonado).not.toBe(cuerpo.total - cuerpo.saldo);
      expect(cuerpo).toMatchObject({ saldo: 12345.67, pagosPendientes: 15000.1, disponible: 0 });
      expect(cuerpo.pagos).toEqual([
        {
          id: confirmado.id,
          monto: 30000.4,
          medio: 'transferencia',
          fecha: '2026-11-01T15:00:00.000Z',
          estado: 'confirmado',
          recibidoPor: { id: dueno.id, nombre: nombres.get(dueno.id) },
          nota: null,
        },
        {
          id: cuadrado.id,
          monto: 20000.25,
          medio: 'efectivo',
          fecha: '2026-11-02T15:00:00.000Z',
          estado: 'cuadrado',
          recibidoPor: { id: repartidor.id, nombre: nombres.get(repartidor.id) },
          nota: null,
        },
        {
          id: pendiente.id,
          monto: 15000.1,
          medio: 'transferencia',
          fecha: '2026-11-03T15:00:00.000Z',
          estado: 'pendiente',
          recibidoPor: { id: encargada.id, nombre: nombres.get(encargada.id) },
          nota: null,
        },
      ]);
      expect(Object.keys(cuerpo).sort()).toEqual(
        [
          'cliente',
          'disponible',
          'fecha',
          'fechaVencimiento',
          'numero',
          'pagos',
          'pagosPendientes',
          'pedido',
          'saldo',
          'total',
          'totalAbonado',
        ].sort(),
      );
    });

    it('sin pagos el total abonado es 0 aunque el saldo sea menor que el total', async function () {
      const factura = await crearFactura({ total: 70000, saldo: 40000 });

      const respuesta = await como(
        encargada.token,
        'get',
        `/api/finanzas/facturas/${factura.numero}/cobro`,
      ).expect(200);

      expect(respuesta.body).toMatchObject({ totalAbonado: 0, pagos: [], disponible: 40000 });
    });

    it('ordena los pagos de la misma fecha por id', async function () {
      const factura = await crearFactura();
      const fecha = new Date('2026-11-05T12:00:00.000Z');
      const ids: number[] = [];
      for (const monto of [300, 100, 200]) {
        const pago = await prisma.pago.create({
          data: { facturaId: factura.id, monto, medio: 'efectivo', recibidoPorId: dueno.id, fecha },
        });
        ids.push(pago.id);
      }
      const anterior = await prisma.pago.create({
        data: {
          facturaId: factura.id,
          monto: 50,
          medio: 'efectivo',
          recibidoPorId: dueno.id,
          fecha: new Date('2026-11-04T12:00:00.000Z'),
        },
      });

      const respuesta = await como(
        dueno.token,
        'get',
        `/api/finanzas/facturas/${factura.numero}/cobro`,
      ).expect(200);

      expect(
        (respuesta.body as CobroFactura).pagos.map(function (pago) {
          return pago.id;
        }),
      ).toEqual([anterior.id, ...ids]);
    });

    it('una factura pagada se consulta con disponible 0 y una anulada o inexistente responde 404', async function () {
      const pagada = await crearFactura({ estadoFactura: 'pagada', saldo: 0 });
      const anulada = await crearFactura({ estadoFactura: 'anulada' });

      const respuesta = await como(
        dueno.token,
        'get',
        `/api/finanzas/facturas/${pagada.numero}/cobro`,
      ).expect(200);
      expect(respuesta.body).toMatchObject({ saldo: 0, disponible: 0 });
      for (const numero of [anulada.numero, 2147483647]) {
        const error = await como(
          dueno.token,
          'get',
          `/api/finanzas/facturas/${numero}/cobro`,
        ).expect(404);
        expect(mensaje(error)).toBe(MENSAJE_NO_VIGENTE);
      }
      await como(dueno.token, 'get', '/api/finanzas/facturas/abc/cobro').expect(400);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get('/api/finanzas/facturas/1/cobro').expect(401);
    });
  });
});
