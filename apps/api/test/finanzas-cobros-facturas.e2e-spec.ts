import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoFactura,
  EstadoPedido,
  FacturaPorCobrar,
  PaginaFacturasPorCobrar,
  Permiso,
  RespuestaInicioSesion,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { Prisma } from './../src/generated/prisma/client';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { fechaEnZona, inicioDelDia, sumarDias } from './../src/comun/fechas/zona-horaria';
import { PrismaService } from './../src/prisma/prisma.service';
import { limpiarExcepciones } from './excepciones-prueba';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-cobros-1';
const PREFIJO_TELEFONO = '3990018';
const RUTA = '/api/finanzas/cobros/facturas';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_PAGINA = 'La página debe ser un número entero mayor o igual a 1';
const MENSAJE_POR_PAGINA = 'El tamaño de página debe ser un número entero entre 1 y 50';

interface PagoPrueba {
  monto: string | number;
  confirmado: boolean;
}

interface DatosFactura {
  repartidorId: number | null;
  estadoPedido?: EstadoPedido;
  estadoFactura?: EstadoFactura;
  total?: string | number;
  saldo?: string | number;
  vencimiento?: Date | null;
  fecha?: Date;
  pagos?: PagoPrueba[];
}

describe('Facturas por cobrar del repartidor (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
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

  function consultar(token: string, consulta = '') {
    return request(app.getHttpServer())
      .get(`${RUTA}${consulta}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function pagina(token = repartidor.token, consulta = '') {
    return (await consultar(token, consulta).expect(200)).body as PaginaFacturasPorCobrar;
  }

  function numeros(facturas: FacturaPorCobrar[]) {
    return facturas.map(function (factura) {
      return factura.numero;
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cobros e2e ${sufijo}`,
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

  async function crearFactura(datos: DatosFactura) {
    const total = datos.total ?? 100000;
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: datos.estadoPedido ?? 'entregado',
        distribuidorId: datos.repartidorId,
        total,
        fechaEntrega: (datos.estadoPedido ?? 'entregado') === 'entregado' ? new Date() : null,
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    const factura = await prisma.factura.create({
      data: {
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        fecha: datos.fecha,
        formaPago: datos.vencimiento ? 'financiado' : 'contado',
        fechaVencimiento: datos.vencimiento ?? null,
        total,
        saldo: datos.saldo ?? total,
        estado: datos.estadoFactura ?? 'pendiente',
      },
    });
    for (const pago of datos.pagos ?? []) {
      await prisma.pago.create({
        data: {
          facturaId: factura.id,
          monto: pago.monto,
          medio: pago.confirmado ? 'transferencia' : 'efectivo',
          recibidoPorId: datos.repartidorId ?? idEncargada,
          confirmado: pago.confirmado,
          confirmadoPorId: pago.confirmado ? idEncargada : null,
        },
      });
    }
    return { numero: factura.numero, id: factura.id, pedidoNumero: pedido.numero };
  }

  async function limpiar() {
    const ids = [...pedidos];
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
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
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } }))
      .id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
  });

  beforeEach(async function () {
    repartidor = await crearUsuarioPrueba('100', 'distribuidor');
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el distribuidor con cobros.registrar y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await pagina(tokenDistribuidor);
      await pagina(repartidor.token);
      await pagina(desarrollador.token);
    });

    it('el dueño y la encargada acceden con cobros.ver_todos', async function () {
      await pagina(tokenDueno);
      await pagina(tokenEncargada);
    });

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
    ])('el %s sin cobros.registrar ni cobros.ver_todos recibe 403', async function (_rol, token) {
      const respuesta = await consultar(token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('quitar cobros.registrar retira el acceso y concederlo lo da, con el mismo token', async function () {
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      await consultar(empacador.token).expect(403);

      await ajustarPermiso(repartidor.id, 'cobros.registrar', 'quitado');
      await ajustarPermiso(empacador.id, 'cobros.registrar', 'concedido');

      await consultar(repartidor.token).expect(403);
      await consultar(empacador.token).expect(200);
    });

    it('quitar cobros.ver_todos a la encargada le retira el acceso y concederlo lo da, con el mismo token', async function () {
      const encargada = await crearUsuarioPrueba('004', 'encargada');
      const empacador = await crearUsuarioPrueba('005', 'empacador');
      await consultar(encargada.token).expect(200);
      await consultar(empacador.token).expect(403);

      await ajustarPermiso(encargada.id, 'cobros.ver_todos', 'quitado');
      await ajustarPermiso(empacador.id, 'cobros.ver_todos', 'concedido');

      await consultar(encargada.token).expect(403);
      await consultar(empacador.token).expect(200);
    });
  });

  describe('alcance', function () {
    it('devuelve solo facturas vigentes con saldo de pedidos entregados por el repartidor', async function () {
      const otro = await crearUsuarioPrueba('003', 'distribuidor');
      const propia = await crearFactura({ repartidorId: repartidor.id });
      const financiada = await crearFactura({
        repartidorId: repartidor.id,
        vencimiento: new Date('2026-12-31T04:59:59.999Z'),
      });
      const ajena = await crearFactura({ repartidorId: otro.id });
      const excluidas = [
        ajena,
        await crearFactura({ repartidorId: null }),
        await crearFactura({ repartidorId: repartidor.id, estadoPedido: 'en_reparto' }),
        await crearFactura({ repartidorId: repartidor.id, estadoPedido: 'empacado' }),
        await crearFactura({ repartidorId: repartidor.id, estadoPedido: 'facturado' }),
        await crearFactura({
          repartidorId: repartidor.id,
          estadoPedido: 'cancelado',
          estadoFactura: 'anulada',
        }),
        await crearFactura({ repartidorId: repartidor.id, estadoFactura: 'anulada' }),
        await crearFactura({ repartidorId: repartidor.id, estadoFactura: 'pagada', saldo: 0 }),
      ];

      const mia = await pagina();
      const delOtro = await pagina(otro.token);

      expect(numeros(mia.facturas)).toEqual([financiada.numero, propia.numero]);
      expect(mia.total).toBe(2);
      expect(numeros(delOtro.facturas)).toEqual([ajena.numero]);
      for (const excluida of excluidas.slice(1)) {
        expect(numeros(mia.facturas)).not.toContain(excluida.numero);
        expect(numeros(delOtro.facturas)).not.toContain(excluida.numero);
      }
    });

    it.each([
      [
        'el dueño',
        function () {
          return Promise.resolve(tokenDueno);
        },
      ],
      [
        'la encargada',
        function () {
          return Promise.resolve(tokenEncargada);
        },
      ],
      [
        'el desarrollador',
        async function () {
          return (await crearUsuarioPrueba('006', 'desarrollador')).token;
        },
      ],
      [
        'un empacador con cobros.ver_todos',
        async function () {
          const empacador = await crearUsuarioPrueba('007', 'empacador');
          await ajustarPermiso(empacador.id, 'cobros.ver_todos', 'concedido');
          return empacador.token;
        },
      ],
      [
        'un repartidor con cobros.ver_todos',
        async function () {
          const otro = await crearUsuarioPrueba('008', 'distribuidor');
          await ajustarPermiso(otro.id, 'cobros.ver_todos', 'concedido');
          return otro.token;
        },
      ],
    ])(
      '%s ve las facturas vigentes con saldo de pedidos entregados de todos los repartidores',
      async function (_quien, obtenerToken) {
        const otro = await crearUsuarioPrueba('003', 'distribuidor');
        const propia = await crearFactura({ repartidorId: repartidor.id });
        const ajena = await crearFactura({ repartidorId: otro.id });
        const sinRepartidor = await crearFactura({ repartidorId: null });
        const excluidas = [
          await crearFactura({ repartidorId: repartidor.id, estadoPedido: 'en_reparto' }),
          await crearFactura({ repartidorId: otro.id, estadoPedido: 'empacado' }),
          await crearFactura({ repartidorId: null, estadoPedido: 'facturado' }),
          await crearFactura({
            repartidorId: otro.id,
            estadoPedido: 'cancelado',
            estadoFactura: 'anulada',
          }),
          await crearFactura({ repartidorId: repartidor.id, estadoFactura: 'anulada' }),
          await crearFactura({ repartidorId: otro.id, estadoFactura: 'pagada', saldo: 0 }),
        ];
        const token = await obtenerToken();

        const resultado = numeros((await pagina(token, '?porPagina=50')).facturas);

        expect(resultado).toEqual(
          expect.arrayContaining([propia.numero, ajena.numero, sinRepartidor.numero]),
        );
        for (const excluida of excluidas) {
          expect(resultado).not.toContain(excluida.numero);
        }
        expect(numeros((await pagina()).facturas)).toEqual([propia.numero]);
        expect(numeros((await pagina(otro.token)).facturas)).toEqual([ajena.numero]);
      },
    );

    it('la consulta global cuenta todas las facturas por cobrar con el mismo orden', async function () {
      const otro = await crearUsuarioPrueba('003', 'distribuidor');
      const sinVencimiento = await crearFactura({ repartidorId: otro.id });
      const tarde = await crearFactura({
        repartidorId: repartidor.id,
        vencimiento: new Date('2027-01-15T04:59:59.999Z'),
      });
      const temprano = await crearFactura({
        repartidorId: otro.id,
        vencimiento: new Date('2026-12-01T04:59:59.999Z'),
      });
      const tempranoPropia = await crearFactura({
        repartidorId: repartidor.id,
        vencimiento: new Date('2026-12-01T04:59:59.999Z'),
      });
      const esperadas = await prisma.factura.count({
        where: { estado: { not: 'anulada' }, saldo: { gt: 0 }, pedido: { estado: 'entregado' } },
      });

      const resultado = await pagina(tokenEncargada, '?porPagina=50');
      const creadas = new Set([
        sinVencimiento.numero,
        tarde.numero,
        temprano.numero,
        tempranoPropia.numero,
      ]);

      expect(resultado.total).toBe(esperadas);
      expect(
        numeros(resultado.facturas).filter(function (numero) {
          return creadas.has(numero);
        }),
      ).toEqual([temprano.numero, tempranoPropia.numero, tarde.numero, sinVencimiento.numero]);
    });

    it('un repartidor sin entregas facturadas recibe una página vacía', async function () {
      await crearFactura({ repartidorId: null });

      expect(await pagina()).toEqual({
        facturas: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
        resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
      });
    });
  });

  describe('pagos pendientes y disponible', function () {
    it('suma solo los pagos sin confirmar y no los descuenta del saldo guardado', async function () {
      const factura = await crearFactura({
        repartidorId: repartidor.id,
        total: 100000,
        saldo: 80000,
        pagos: [
          { monto: 20000, confirmado: true },
          { monto: 30000, confirmado: false },
          { monto: '10000.50', confirmado: false },
        ],
      });

      const [resultado] = (await pagina()).facturas;

      expect(resultado).toMatchObject({
        numero: factura.numero,
        total: 100000,
        saldo: 80000,
        pagosPendientes: 40000.5,
        disponible: 39999.5,
      });
      const guardada = await prisma.factura.findUniqueOrThrow({ where: { id: factura.id } });
      expect(guardada.saldo.toNumber()).toBe(80000);
    });

    it('sin pagos pendientes el disponible es el saldo completo', async function () {
      await crearFactura({ repartidorId: repartidor.id, total: '45000.75', saldo: '12345.67' });

      const [resultado] = (await pagina()).facturas;

      expect(resultado).toMatchObject({
        total: 45000.75,
        saldo: 12345.67,
        pagosPendientes: 0,
        disponible: 12345.67,
      });
    });

    it.each([
      ['iguales al saldo', 50000],
      ['mayores que el saldo', 70000],
    ])('con pagos pendientes %s el disponible es 0', async function (_caso, pendiente) {
      await crearFactura({
        repartidorId: repartidor.id,
        saldo: 50000,
        pagos: [{ monto: pendiente, confirmado: false }],
      });

      const [resultado] = (await pagina()).facturas;

      expect(resultado.pagosPendientes).toBe(pendiente);
      expect(resultado.disponible).toBe(0);
    });
  });

  describe('privacidad', function () {
    it('devuelve solo número, fechas, total, saldo, cliente, pedido, pendientes y disponible', async function () {
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const fecha = new Date('2026-11-10T15:30:00.000Z');
      const vencimiento = new Date('2026-12-10T04:59:59.999Z');
      const factura = await crearFactura({
        repartidorId: repartidor.id,
        fecha,
        vencimiento,
        pagos: [{ monto: 1000, confirmado: false }],
      });

      const respuesta = await consultar(repartidor.token).expect(200);
      const cuerpo = respuesta.body as PaginaFacturasPorCobrar;

      expect(Object.keys(cuerpo).sort()).toEqual([
        'facturas',
        'pagina',
        'porPagina',
        'resumen',
        'total',
        'totalPaginas',
      ]);
      expect(cuerpo.facturas).toEqual([
        {
          numero: factura.numero,
          fecha: fecha.toISOString(),
          fechaVencimiento: vencimiento.toISOString(),
          total: 100000,
          saldo: 100000,
          cliente: { id: idCliente, nombre: cliente.nombre },
          pedido: { numero: factura.pedidoNumero },
          pagosPendientes: 1000,
          disponible: 99000,
        },
      ]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /telefono|direccion|precio|estado|id$|pagos$|recibido|confirmado/i,
        ),
      ).toEqual(['.facturas[0].cliente.id']);
    });
  });

  describe('resumen', function () {
    function haceDias(dias: number, hora = '12:00') {
      const dia = sumarDias(fechaEnZona(new Date()), -dias);
      const [horas, minutos] = hora.split(':').map(Number);
      return new Date(inicioDelDia(dia).getTime() + (horas * 60 + minutos) * 60_000);
    }

    async function consultarConFecha(token: string, consulta = '') {
      const antes = fechaEnZona(new Date());
      const resultado = await pagina(token, consulta);
      const despues = fechaEnZona(new Date());
      return { resultado, cortes: [antes, despues] };
    }

    function promedioEsperado(fechas: Date[], corte: string) {
      if (fechas.length === 0) {
        return null;
      }
      const corteUtc = Date.parse(`${corte}T00:00:00.000Z`);
      const suma = fechas.reduce(function (acumulado, fecha) {
        return (
          acumulado +
          Math.round((corteUtc - Date.parse(`${fechaEnZona(fecha)}T00:00:00.000Z`)) / 86_400_000)
        );
      }, 0);
      return Math.round((suma / fechas.length) * 10) / 10;
    }

    async function facturasGlobales() {
      return prisma.factura.findMany({
        where: {
          estado: { not: 'anulada' },
          saldo: { gt: 0 },
          pedido: { estado: 'entregado' },
        },
        select: { fecha: true, saldo: true },
      });
    }

    it('una lista vacía tiene total por cobrar 0 y antigüedad nula', async function () {
      await crearFactura({ repartidorId: repartidor.id, saldo: 0, estadoFactura: 'pagada' });

      const resultado = await pagina();

      expect(resultado.total).toBe(0);
      expect(resultado.resumen).toEqual({ totalPorCobrar: 0, antiguedadPromedioDias: null });
    });

    it('resume todas las páginas del repartidor con el saldo guardado y la antigüedad en días de Bogotá', async function () {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      await crearFactura({
        repartidorId: repartidor.id,
        total: '100.10',
        saldo: '0.10',
        fecha: haceDias(10),
        pagos: [{ monto: '0.05', confirmado: false }],
      });
      await crearFactura({ repartidorId: repartidor.id, saldo: '0.20', fecha: haceDias(3) });
      await crearFactura({
        repartidorId: repartidor.id,
        total: '20000',
        saldo: '12345.67',
        fecha: haceDias(1, '23:30'),
        pagos: [{ monto: '12345.67', confirmado: false }],
      });
      await crearFactura({ repartidorId: otro.id, saldo: 999, fecha: haceDias(40) });
      await crearFactura({
        repartidorId: repartidor.id,
        estadoFactura: 'anulada',
        fecha: haceDias(50),
      });
      await crearFactura({
        repartidorId: repartidor.id,
        estadoFactura: 'pagada',
        saldo: 0,
        fecha: haceDias(60),
      });
      await crearFactura({
        repartidorId: repartidor.id,
        estadoPedido: 'en_reparto',
        fecha: haceDias(70),
      });

      const paginas = [];
      for (const numero of [1, 2, 3, 4]) {
        paginas.push(await consultarConFecha(repartidor.token, `?pagina=${numero}&porPagina=1`));
      }

      for (const { resultado, cortes } of paginas) {
        expect(resultado.total).toBe(3);
        expect(resultado.totalPaginas).toBe(3);
        expect(resultado.resumen.totalPorCobrar).toBe(12345.97);
        expect(
          cortes.map(function (corte) {
            return promedioEsperado([haceDias(10), haceDias(3), haceDias(1, '23:30')], corte);
          }),
        ).toContain(resultado.resumen.antiguedadPromedioDias);
      }
      expect(paginas[0].resultado.resumen.antiguedadPromedioDias).toBe(4.7);
      expect(
        paginas.map(function ({ resultado }) {
          return resultado.facturas.length;
        }),
      ).toEqual([1, 1, 1, 0]);
    });

    it('la factura de anoche en Bogotá cuenta un día aunque en UTC sea hoy', async function () {
      const fecha = haceDias(1, '23:30');
      await crearFactura({ repartidorId: repartidor.id, fecha });

      const { resultado, cortes } = await consultarConFecha(repartidor.token);

      expect(fechaEnZona(fecha)).not.toBe(fecha.toISOString().slice(0, 10));
      expect(
        cortes.map(function (corte) {
          return promedioEsperado([fecha], corte);
        }),
      ).toContain(resultado.resumen.antiguedadPromedioDias);
      expect(resultado.resumen.antiguedadPromedioDias).toBe(1);
    });

    it('la vista global resume todas las facturas por cobrar de todos los repartidores', async function () {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      await crearFactura({ repartidorId: repartidor.id, saldo: '0.10', fecha: haceDias(5) });
      await crearFactura({ repartidorId: otro.id, saldo: '0.20', fecha: haceDias(2) });
      await crearFactura({ repartidorId: null, saldo: '7.07', fecha: haceDias(9) });

      for (const token of [tokenDueno, tokenEncargada]) {
        const filas = await facturasGlobales();
        const { resultado, cortes } = await consultarConFecha(token, '?porPagina=1');
        const esperado = filas.reduce(function (suma, fila) {
          return suma.plus(fila.saldo);
        }, new Prisma.Decimal(0));

        expect(resultado.total).toBe(filas.length);
        expect(resultado.facturas).toHaveLength(1);
        expect(resultado.resumen.totalPorCobrar).toBe(esperado.toNumber());
        expect(
          cortes.map(function (corte) {
            return promedioEsperado(
              filas.map(function (fila) {
                return fila.fecha;
              }),
              corte,
            );
          }),
        ).toContain(resultado.resumen.antiguedadPromedioDias);
      }
      const propio = await pagina(repartidor.token);
      expect(propio.total).toBe(1);
      expect(propio.resumen.totalPorCobrar).toBe(0.1);
    });
  });

  describe('orden y paginación', function () {
    async function crearVarias() {
      const sinVencimientoA = await crearFactura({ repartidorId: repartidor.id });
      const tarde = await crearFactura({
        repartidorId: repartidor.id,
        vencimiento: new Date('2027-01-15T04:59:59.999Z'),
      });
      const tempranoA = await crearFactura({
        repartidorId: repartidor.id,
        vencimiento: new Date('2026-12-01T04:59:59.999Z'),
      });
      const sinVencimientoB = await crearFactura({ repartidorId: repartidor.id });
      const tempranoB = await crearFactura({
        repartidorId: repartidor.id,
        vencimiento: new Date('2026-12-01T04:59:59.999Z'),
      });
      return [tempranoA, tempranoB, tarde, sinVencimientoA, sinVencimientoB].map(function (f) {
        return f.numero;
      });
    }

    it('ordena por vencimiento más antiguo, sin vencimiento al final y por número como desempate', async function () {
      const esperado = await crearVarias();

      const resultado = await pagina();

      expect(numeros(resultado.facturas)).toEqual(esperado);
      expect(resultado).toMatchObject({ total: 5, pagina: 1, porPagina: 20, totalPaginas: 1 });
    });

    it('pagina con pagina y porPagina conservando el orden', async function () {
      const esperado = await crearVarias();

      const primera = await pagina(repartidor.token, '?porPagina=2');
      const segunda = await pagina(repartidor.token, '?pagina=2&porPagina=2');
      const tercera = await pagina(repartidor.token, '?pagina=3&porPagina=2');
      const fuera = await pagina(repartidor.token, '?pagina=4&porPagina=2');

      expect(numeros(primera.facturas)).toEqual(esperado.slice(0, 2));
      expect(numeros(segunda.facturas)).toEqual(esperado.slice(2, 4));
      expect(numeros(tercera.facturas)).toEqual(esperado.slice(4));
      expect(fuera.facturas).toEqual([]);
      for (const [resultado, numeroPagina] of [
        [primera, 1],
        [segunda, 2],
        [tercera, 3],
        [fuera, 4],
      ] as const) {
        expect(resultado).toMatchObject({
          total: 5,
          pagina: numeroPagina,
          porPagina: 2,
          totalPaginas: 3,
        });
      }
    });

    it('acepta porPagina 50', async function () {
      expect((await pagina(repartidor.token, '?porPagina=50')).porPagina).toBe(50);
    });

    it.each([
      ['pagina=0', MENSAJE_PAGINA],
      ['pagina=-1', MENSAJE_PAGINA],
      ['pagina=1.5', MENSAJE_PAGINA],
      ['pagina=abc', MENSAJE_PAGINA],
      ['porPagina=0', MENSAJE_POR_PAGINA],
      ['porPagina=51', MENSAJE_POR_PAGINA],
      ['porPagina=abc', MENSAJE_POR_PAGINA],
    ])('rechaza %s con 400', async function (consulta, mensaje) {
      const respuesta = await consultar(repartidor.token, `?${consulta}`).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
    });

    it('rechaza filtros no soportados', async function () {
      await consultar(repartidor.token, '?clienteId=1').expect(400);
    });
  });
});
