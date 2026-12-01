import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type {
  EstadoFactura,
  EstadoPedido,
  PaginaFacturasCompletadas,
  PaginaHistorialCobros,
  PaginaFacturasPorCobrar,
  Permiso,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { Prisma } from './../src/generated/prisma/client';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { fechaEnZona, inicioDelDia, sumarDias } from './../src/comun/fechas/zona-horaria';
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
const CONTRASENA_PRUEBA = 'clave-cobros-1';
const PREFIJO_TELEFONO = '3990018';
const PREFIJO_CLIENTE = '3990052';
const RUTA = '/api/finanzas/cobros/facturas';
const RUTA_COMPLETADAS = '/api/finanzas/cobros/facturas-completadas';
const RUTA_HISTORIAL = '/api/finanzas/cobros/historial';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_PAGINA = 'La página debe ser un número entero mayor o igual a 1';
const MENSAJE_POR_PAGINA = 'El tamaño de página debe ser un número entero entre 1 y 50';

interface PagoPrueba {
  monto: string | number;
  confirmado: boolean;
}

interface DatosFactura {
  repartidorId: number | null;
  clienteId?: number;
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
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let repartidor: { id: number; token: string };
  const pedidos = new Set<number>();
  const cuadres = new Set<number>();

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

  function numeros(facturas: { numero: number }[]) {
    return facturas.map(function (factura) {
      return factura.numero;
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cobros e2e ${sufijo}`,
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
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: datos.clienteId ?? idCliente,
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
        empresaId: EMPRESA_INICIAL_ID,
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
          empresaId: EMPRESA_INICIAL_ID,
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
    await limpiarExcepciones();
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { id: { in: [...cuadres] } } });
    cuadres.clear();
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    await prisma.cliente.deleteMany({ where: { telefono: { startsWith: PREFIJO_CLIENTE } } });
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

  describe('total abonado', function () {
    async function cuadrar(facturaId: number, monto: string | number) {
      const cuadre = await prisma.cuadreEfectivo.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          distribuidorId: repartidor.id,
          recibidoPorId: idEncargada,
          montoEsperado: monto,
          montoEntregado: monto,
          diferencia: 0,
        },
      });
      cuadres.add(cuadre.id);
      await prisma.pago.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          facturaId,
          monto,
          medio: 'efectivo',
          recibidoPorId: repartidor.id,
          confirmado: true,
          confirmadoPorId: idEncargada,
          cuadreId: cuadre.id,
        },
      });
    }

    async function abonadoDe(numero: number, token = repartidor.token) {
      const resultado = await pagina(token, '?porPagina=50');
      const factura = resultado.facturas.find(function (item) {
        return item.numero === numero;
      });
      return factura?.totalAbonado;
    }

    it('suma con decimales exactos los pagos confirmados y cuadrados y excluye los pendientes', async function () {
      const factura = await crearFactura({
        repartidorId: repartidor.id,
        total: '1000.00',
        saldo: '999.00',
        pagos: [
          { monto: '0.10', confirmado: true },
          { monto: '0.20', confirmado: true },
          { monto: '500.55', confirmado: false },
        ],
      });
      await cuadrar(factura.id, '12345.67');

      const [resultado] = (await pagina()).facturas;

      expect(resultado.totalAbonado).toBe(12345.97);
      expect(resultado.totalAbonado).not.toBe(resultado.total - resultado.saldo);
      expect(resultado).toMatchObject({ pagosPendientes: 500.55, saldo: 999, total: 1000 });
    });

    it.each([
      ['sin pagos', []],
      ['solo con pagos pendientes', [{ monto: '300.33', confirmado: false }]],
    ])('una factura %s tiene total abonado 0', async function (_caso, pagos) {
      await crearFactura({ repartidorId: repartidor.id, total: 5000, saldo: 4000, pagos });

      const [resultado] = (await pagina()).facturas;

      expect(resultado.totalAbonado).toBe(0);
    });

    it('cada factura suma solo sus propios pagos, en la vista global, con búsqueda y en otras páginas', async function () {
      const primera = await crearFactura({
        repartidorId: repartidor.id,
        pagos: [
          { monto: '10.01', confirmado: true },
          { monto: '0.07', confirmado: false },
        ],
      });
      const segunda = await crearFactura({
        repartidorId: repartidor.id,
        pagos: [
          { monto: '20.02', confirmado: true },
          { monto: '30.03', confirmado: true },
        ],
      });
      await cuadrar(segunda.id, '0.01');

      expect(await abonadoDe(primera.numero)).toBe(10.01);
      expect(await abonadoDe(segunda.numero)).toBe(50.06);
      expect((await pagina()).facturas).toEqual([
        expect.objectContaining({
          numero: primera.numero,
          pagosPendientes: 0.07,
          totalAbonado: 10.01,
        }),
        expect.objectContaining({
          numero: segunda.numero,
          pagosPendientes: 0,
          totalAbonado: 50.06,
        }),
      ]);
      expect(await abonadoDe(segunda.numero, tokenEncargada)).toBe(50.06);
      const paginaDos = await pagina(repartidor.token, '?porPagina=1&pagina=2');
      expect(paginaDos.facturas).toEqual([
        expect.objectContaining({ numero: segunda.numero, totalAbonado: 50.06 }),
      ]);
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const buscada = await consultar(
        repartidor.token,
        `?busqueda=${encodeURIComponent(cliente.nombre)}`,
      ).expect(200);
      expect((buscada.body as PaginaFacturasPorCobrar).facturas).toEqual([
        expect.objectContaining({ numero: primera.numero, totalAbonado: 10.01 }),
        expect.objectContaining({ numero: segunda.numero, totalAbonado: 50.06 }),
      ]);
      expect(buscada.text).not.toContain(cliente.telefono);
      expect(buscarClaves(buscada.body, /telefono|direccion|pagos$|confirmado|cuadre/i)).toEqual(
        [],
      );
    });

    it('no cambia el resumen global, que sigue sumando el saldo guardado', async function () {
      const factura = await crearFactura({
        repartidorId: repartidor.id,
        total: 1000,
        saldo: 700,
        pagos: [{ monto: 300, confirmado: true }],
      });

      const resultado = await pagina();

      expect(resultado.facturas).toEqual([
        expect.objectContaining({ numero: factura.numero, totalAbonado: 300 }),
      ]);
      expect(resultado.resumen.totalPorCobrar).toBe(700);
    });
  });

  describe('puedeRegistrarCobro', function () {
    function porNumero(resultado: PaginaFacturasPorCobrar) {
      return Object.fromEntries(
        resultado.facturas.map(function (factura) {
          return [factura.numero, factura.puedeRegistrarCobro];
        }),
      );
    }

    async function preparar() {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      const propia = await crearFactura({ repartidorId: repartidor.id });
      const ajena = await crearFactura({ repartidorId: otro.id });
      const sinRepartidor = await crearFactura({ repartidorId: null });
      return { propia, ajena, sinRepartidor };
    }

    it('con permisos mixtos solo marca como cobrables las facturas que entregó la persona', async function () {
      const { propia, ajena, sinRepartidor } = await preparar();
      await ajustarPermiso(repartidor.id, 'cobros.ver_todos', 'concedido');

      const respuesta = await consultar(repartidor.token, '?porPagina=50').expect(200);
      const marcas = porNumero(respuesta.body as PaginaFacturasPorCobrar);

      expect(marcas[propia.numero]).toBe(true);
      expect(marcas[ajena.numero]).toBe(false);
      expect(marcas[sinRepartidor.numero]).toBe(false);
      expect(buscarClaves(respuesta.body, /distribuidor|repartidor|id$/i)).toEqual(
        (respuesta.body as PaginaFacturasPorCobrar).facturas.map(function (_factura, indice) {
          return `.facturas[${indice}].cliente.id`;
        }),
      );

      const buscada = porNumero(
        await pagina(
          repartidor.token,
          `?porPagina=50&busqueda=${encodeURIComponent('Tienda La Esquina')}`,
        ),
      );
      expect(buscada[propia.numero]).toBe(true);
      expect(buscada[ajena.numero]).toBe(false);

      const registrar = function (numero: number) {
        return request(app.getHttpServer())
          .post(`/api/finanzas/facturas/${numero}/pagos`)
          .set('Authorization', `Bearer ${repartidor.token}`)
          .send({ monto: 1, medio: 'efectivo', claveIdempotencia: randomUUID() });
      };
      await registrar(ajena.numero).expect(404);
      await registrar(propia.numero).expect(201);
    });

    it('el repartidor sin vista global puede registrar todas las suyas', async function () {
      const { propia } = await preparar();

      expect(porNumero(await pagina())).toEqual({ [propia.numero]: true });
    });

    it('con cobros.registrar_todos todas las facturas son cobrables', async function () {
      const { propia, ajena, sinRepartidor } = await preparar();

      const marcas = porNumero(await pagina(tokenEncargada, '?porPagina=50'));

      for (const factura of [propia, ajena, sinRepartidor]) {
        expect(marcas[factura.numero]).toBe(true);
      }
    });

    it('sin permisos de registro ninguna factura es cobrable', async function () {
      const { propia, ajena } = await preparar();
      const consulta = await crearUsuarioPrueba('300', 'empacador');
      await ajustarPermiso(consulta.id, 'cobros.ver_todos', 'concedido');

      const marcas = porNumero(await pagina(consulta.token, '?porPagina=50'));

      expect(marcas[propia.numero]).toBe(false);
      expect(marcas[ajena.numero]).toBe(false);
      expect(
        Object.values(marcas).every(function (valor) {
          return valor === false;
        }),
      ).toBe(true);
    });
  });

  describe('facturas completadas', function () {
    function consultarCompletadas(token: string, consulta = '') {
      return request(app.getHttpServer())
        .get(`${RUTA_COMPLETADAS}${consulta}`)
        .set('Authorization', `Bearer ${token}`);
    }

    async function completadas(token = repartidor.token, consulta = '') {
      return (await consultarCompletadas(token, consulta).expect(200))
        .body as PaginaFacturasCompletadas;
    }

    function crearPagada(datos: Partial<DatosFactura> = {}) {
      return crearFactura({
        repartidorId: repartidor.id,
        total: 1000,
        saldo: 0,
        estadoFactura: 'pagada',
        pagos: [
          { monto: '999.90', confirmado: true },
          { monto: '0.10', confirmado: true },
        ],
        ...datos,
      });
    }

    function crearCliente(nombre: string, sufijo: string) {
      return prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          nombre,
          telefono: `${PREFIJO_CLIENTE}${sufijo}`,
          direccion: `Dirección privada ${sufijo}`,
        },
      });
    }

    it('incluye solo las pagadas con saldo 0, no las abiertas con efectivo sin cuadrar ni las anuladas', async function () {
      const pagada = await crearPagada();
      await crearFactura({
        repartidorId: repartidor.id,
        total: 1000,
        saldo: 1000,
        pagos: [{ monto: 1000, confirmado: false }],
      });
      await crearFactura({
        repartidorId: repartidor.id,
        total: 1000,
        saldo: 0,
        estadoFactura: 'anulada',
        pagos: [{ monto: 1000, confirmado: true }],
      });

      const resultado = await completadas();

      expect(numeros(resultado.facturas)).toEqual([pagada.numero]);
      expect(resultado.facturas[0].totalAbonado).toBe(1000);
      expect(resultado.total).toBe(1);
    });

    it('devuelve solo número, fecha, total, abonado, cliente y pedido', async function () {
      const cliente = await crearCliente('Cliente Completado Privado', '4321');
      const fecha = new Date('2026-11-12T15:00:00.000Z');
      const pagada = await crearPagada({ clienteId: cliente.id, fecha });

      const respuesta = await consultarCompletadas(repartidor.token).expect(200);
      const cuerpo = respuesta.body as PaginaFacturasCompletadas;

      expect(Object.keys(cuerpo).sort()).toEqual([
        'facturas',
        'pagina',
        'porPagina',
        'resumen',
        'total',
        'totalPaginas',
      ]);
      expect(cuerpo.resumen).toEqual({ totalAbonado: 1000 });
      expect(cuerpo.facturas).toEqual([
        {
          numero: pagada.numero,
          fecha: fecha.toISOString(),
          total: 1000,
          totalAbonado: 1000,
          cliente: { id: cliente.id, nombre: 'Cliente Completado Privado' },
          pedido: { numero: pagada.pedidoNumero },
        },
      ]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain('Dirección privada');
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /telefono|direccion|distribuidor|repartidor|pagos$|estado|saldo|recibido|confirmado|cuadre/i,
        ),
      ).toEqual([]);
    });

    it('el repartidor solo ve las de pedidos que entregó y la vista global las de todos', async function () {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      const propia = await crearPagada();
      const ajena = await crearPagada({ repartidorId: otro.id });
      const sinEntregar = await crearPagada({ estadoPedido: 'empacado' });
      const sinRepartidor = await crearPagada({ repartidorId: null });
      const creadas = new Set([
        propia.numero,
        ajena.numero,
        sinEntregar.numero,
        sinRepartidor.numero,
      ]);

      expect(numeros((await completadas()).facturas)).toEqual([propia.numero]);
      const consulta = await crearUsuarioPrueba('300', 'empacador');
      await ajustarPermiso(consulta.id, 'cobros.ver_todos', 'concedido');
      for (const token of [tokenEncargada, consulta.token]) {
        const globales = numeros((await completadas(token, '?porPagina=50')).facturas).filter(
          function (numero) {
            return creadas.has(numero);
          },
        );
        expect(globales).toEqual(
          [...creadas].sort(function (a, b) {
            return b - a;
          }),
        );
      }
      await consultarCompletadas(tokenEmpacador).expect(403);
      await consultarCompletadas(tokenCliente).expect(403);
      await request(app.getHttpServer()).get(RUTA_COMPLETADAS).expect(401);
    });

    it('busca por nombre o teléfono del cliente y pagina en orden de número descendente', async function () {
      const zuniga = await crearCliente('Ferretería Zuniga Completa', '1111');
      const ortiz = await crearCliente('Tienda Ortiz Completa', '2222');
      const primera = await crearPagada({ clienteId: zuniga.id });
      const segunda = await crearPagada({ clienteId: zuniga.id });
      const deOrtiz = await crearPagada({ clienteId: ortiz.id });

      const porNombre = await completadas(repartidor.token, '?busqueda=%20zuniga%20');
      expect(numeros(porNombre.facturas)).toEqual([segunda.numero, primera.numero]);
      const porTelefono = await completadas(
        repartidor.token,
        `?busqueda=${encodeURIComponent('052 2222')}`,
      );
      expect(numeros(porTelefono.facturas)).toEqual([deOrtiz.numero]);
      expect(await completadas(repartidor.token, '?busqueda=%20%20')).toEqual(await completadas());

      const paginaUno = await completadas(repartidor.token, '?porPagina=2');
      const paginaDos = await completadas(repartidor.token, '?porPagina=2&pagina=2');
      expect(numeros(paginaUno.facturas)).toEqual([deOrtiz.numero, segunda.numero]);
      expect(numeros(paginaDos.facturas)).toEqual([primera.numero]);
      expect(paginaDos).toMatchObject({ total: 3, pagina: 2, porPagina: 2, totalPaginas: 2 });
      await consultarCompletadas(repartidor.token, `?busqueda=${'a'.repeat(101)}`).expect(400);
      await consultarCompletadas(repartidor.token, '?porPagina=51').expect(400);
    });

    it('el resumen suma con decimales exactos los pagos confirmados de todas las páginas', async function () {
      const pagadas = [
        await crearPagada({
          total: '0.30',
          pagos: [
            { monto: '0.10', confirmado: true },
            { monto: '0.20', confirmado: true },
          ],
        }),
        await crearPagada({ total: '0.05', pagos: [{ monto: '0.05', confirmado: true }] }),
        await crearPagada({
          total: '12345.62',
          pagos: [{ monto: '12345.62', confirmado: true }],
        }),
      ];
      await crearFactura({
        repartidorId: repartidor.id,
        total: 1000,
        saldo: 500,
        pagos: [{ monto: 500, confirmado: true }],
      });
      await crearFactura({
        repartidorId: repartidor.id,
        total: 700,
        saldo: 0,
        estadoFactura: 'anulada',
        pagos: [{ monto: 700, confirmado: true }],
      });

      for (const numero of [1, 2, 3, 4]) {
        const resultado = await completadas(repartidor.token, `?porPagina=1&pagina=${numero}`);
        expect(resultado.total).toBe(pagadas.length);
        expect(resultado.resumen).toEqual({ totalAbonado: 12345.97 });
        expect(resultado.facturas).toHaveLength(numero <= 3 ? 1 : 0);
      }
    });

    it('el resumen respeta la búsqueda y el alcance por permisos, y vale 0 sin coincidencias', async function () {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      const zuniga = await crearCliente('Ferretería Zuniga Resumen', '3333');
      const ortiz = await crearCliente('Tienda Ortiz Resumen', '4444');
      await crearPagada({
        clienteId: zuniga.id,
        total: '10.01',
        pagos: [{ monto: '10.01', confirmado: true }],
      });
      await crearPagada({
        clienteId: zuniga.id,
        repartidorId: otro.id,
        total: '20.02',
        pagos: [{ monto: '20.02', confirmado: true }],
      });
      await crearPagada({
        clienteId: ortiz.id,
        total: '40.04',
        pagos: [{ monto: '40.04', confirmado: true }],
      });

      const propia = await completadas(repartidor.token, '?busqueda=zuniga%20resumen');
      expect(propia.total).toBe(1);
      expect(propia.resumen).toEqual({ totalAbonado: 10.01 });
      const global = await completadas(tokenEncargada, '?busqueda=zuniga%20resumen');
      expect(global.total).toBe(2);
      expect(global.resumen).toEqual({ totalAbonado: 30.03 });
      const porTelefono = await completadas(
        tokenEncargada,
        `?busqueda=${encodeURIComponent('052 4444')}`,
      );
      expect(porTelefono.resumen).toEqual({ totalAbonado: 40.04 });
      expect(await completadas(otro.token)).toMatchObject({
        total: 1,
        resumen: { totalAbonado: 20.02 },
      });

      expect(
        await completadas(tokenEncargada, '?busqueda=sin%20coincidencias%20aqui'),
      ).toMatchObject({ facturas: [], total: 0, resumen: { totalAbonado: 0 } });
      const sinCompletadas = await crearUsuarioPrueba('400', 'distribuidor');
      expect(await completadas(sinCompletadas.token)).toEqual({
        facturas: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
        resumen: { totalAbonado: 0 },
      });
    });
  });

  describe('historial de cobros', function () {
    interface DatosPagoHistorial {
      monto?: string | number;
      medio?: 'efectivo' | 'transferencia';
      estado?: 'pendiente' | 'confirmado' | 'cuadrado';
      fecha?: Date;
      nota?: string | null;
      recibidoPorId?: number;
    }

    function consultarHistorial(token: string, consulta = '') {
      return request(app.getHttpServer())
        .get(`${RUTA_HISTORIAL}${consulta}`)
        .set('Authorization', `Bearer ${token}`);
    }

    async function historial(token = repartidor.token, consulta = '') {
      return (await consultarHistorial(token, consulta).expect(200)).body as PaginaHistorialCobros;
    }

    function ascendente(a: number, b: number) {
      return a - b;
    }

    function ids(resultado: PaginaHistorialCobros) {
      return resultado.pagos.map(function (pago) {
        return pago.id;
      });
    }

    async function crearPago(facturaId: number, datos: DatosPagoHistorial = {}) {
      const estado = datos.estado ?? 'pendiente';
      let cuadreId: number | null = null;
      if (estado === 'cuadrado') {
        const cuadre = await prisma.cuadreEfectivo.create({
          data: {
            empresaId: EMPRESA_INICIAL_ID,
            distribuidorId: repartidor.id,
            recibidoPorId: idEncargada,
            montoEsperado: datos.monto ?? 100,
            montoEntregado: datos.monto ?? 100,
            diferencia: 0,
          },
        });
        cuadres.add(cuadre.id);
        cuadreId = cuadre.id;
      }
      return prisma.pago.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          facturaId,
          monto: datos.monto ?? 100,
          medio: datos.medio ?? 'efectivo',
          recibidoPorId: datos.recibidoPorId ?? repartidor.id,
          confirmado: estado !== 'pendiente',
          confirmadoPorId: estado === 'pendiente' ? null : idEncargada,
          cuadreId,
          fecha: datos.fecha,
          nota: datos.nota ?? null,
        },
      });
    }

    function crearCliente(nombre: string, sufijo: string) {
      return prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          nombre,
          telefono: `${PREFIJO_CLIENTE}${sufijo}`,
          direccion: `Dirección privada ${sufijo}`,
        },
      });
    }

    it('el repartidor ve solo los pagos de sus pedidos entregados y la vista global los de todos, sin facturas anuladas', async function () {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      const propia = await crearFactura({ repartidorId: repartidor.id });
      const ajena = await crearFactura({ repartidorId: otro.id });
      const sinEntregar = await crearFactura({
        repartidorId: repartidor.id,
        estadoPedido: 'empacado',
      });
      const anulada = await crearFactura({ repartidorId: repartidor.id, estadoFactura: 'anulada' });
      const pagoPropio = await crearPago(propia.id);
      const pagoAjeno = await crearPago(ajena.id, { recibidoPorId: otro.id });
      const pagoSinEntregar = await crearPago(sinEntregar.id, { recibidoPorId: idEncargada });
      const pagoAnulado = await crearPago(anulada.id);

      expect(ids(await historial())).toEqual([pagoPropio.id]);
      const consulta = await crearUsuarioPrueba('300', 'empacador');
      await ajustarPermiso(consulta.id, 'cobros.ver_todos', 'concedido');
      for (const token of [tokenEncargada, consulta.token]) {
        const globales = ids(await historial(token, '?porPagina=50')).filter(function (id) {
          return [pagoPropio.id, pagoAjeno.id, pagoSinEntregar.id, pagoAnulado.id].includes(id);
        });
        expect(globales.sort(ascendente)).toEqual(
          [pagoPropio.id, pagoAjeno.id, pagoSinEntregar.id].sort(ascendente),
        );
      }
      await consultarHistorial(tokenEmpacador).expect(403);
      await consultarHistorial(tokenCliente).expect(403);
      await request(app.getHttpServer()).get(RUTA_HISTORIAL).expect(401);
    });

    it('devuelve solo los datos del pago, factura, pedido, cliente y quién lo recibió, con su estado real', async function () {
      const cliente = await crearCliente('Cliente Historial Privado', '5555');
      const factura = await crearFactura({ repartidorId: repartidor.id, clienteId: cliente.id });
      const pendiente = await crearPago(factura.id, {
        monto: '10.01',
        medio: 'transferencia',
        fecha: new Date('2026-11-03T15:00:00.000Z'),
        nota: 'Consignó desde Bancolombia',
      });
      const confirmado = await crearPago(factura.id, {
        monto: '20.02',
        estado: 'confirmado',
        medio: 'transferencia',
        fecha: new Date('2026-11-02T15:00:00.000Z'),
      });
      const cuadrado = await crearPago(factura.id, {
        monto: '30.03',
        estado: 'cuadrado',
        fecha: new Date('2026-11-01T15:00:00.000Z'),
      });
      const nombre = (await prisma.usuario.findUniqueOrThrow({ where: { id: repartidor.id } }))
        .nombre;

      const respuesta = await consultarHistorial(repartidor.token).expect(200);
      const cuerpo = respuesta.body as PaginaHistorialCobros;

      expect(Object.keys(cuerpo).sort()).toEqual([
        'pagina',
        'pagos',
        'porPagina',
        'total',
        'totalPaginas',
      ]);
      const comun = {
        factura: { numero: factura.numero },
        pedido: { numero: factura.pedidoNumero },
        cliente: { id: cliente.id, nombre: 'Cliente Historial Privado' },
        recibidoPor: { id: repartidor.id, nombre },
      };
      expect(cuerpo.pagos).toEqual([
        {
          id: pendiente.id,
          monto: 10.01,
          medio: 'transferencia',
          fecha: '2026-11-03T15:00:00.000Z',
          nota: 'Consignó desde Bancolombia',
          motivo: null,
          estado: 'pendiente',
          ...comun,
        },
        {
          id: confirmado.id,
          monto: 20.02,
          medio: 'transferencia',
          fecha: '2026-11-02T15:00:00.000Z',
          nota: null,
          motivo: null,
          estado: 'confirmado',
          ...comun,
        },
        {
          id: cuadrado.id,
          monto: 30.03,
          medio: 'efectivo',
          fecha: '2026-11-01T15:00:00.000Z',
          nota: null,
          motivo: null,
          estado: 'cuadrado',
          ...comun,
        },
      ]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain('Dirección privada');
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /telefono|direccion|correo|distribuidor|repartidor|saldo|confirmado|cuadre|clave|origen/i,
        ),
      ).toEqual([]);
    });

    it('ordena del más reciente al más antiguo, desempata por id y pagina con búsqueda por nombre o teléfono', async function () {
      const zuniga = await crearCliente('Ferretería Zuniga Historial', '6666');
      const ortiz = await crearCliente('Tienda Ortiz Historial', '7777');
      const deZuniga = await crearFactura({ repartidorId: repartidor.id, clienteId: zuniga.id });
      const deOrtiz = await crearFactura({ repartidorId: repartidor.id, clienteId: ortiz.id });
      const mismaFecha = new Date('2026-11-05T12:00:00.000Z');
      const antiguo = await crearPago(deZuniga.id, { fecha: new Date('2026-11-01T12:00:00.000Z') });
      const empateA = await crearPago(deZuniga.id, { fecha: mismaFecha });
      const empateB = await crearPago(deZuniga.id, { fecha: mismaFecha });
      const deOrtizPago = await crearPago(deOrtiz.id, {
        fecha: new Date('2026-11-03T12:00:00.000Z'),
      });

      expect(ids(await historial())).toEqual([empateB.id, empateA.id, deOrtizPago.id, antiguo.id]);
      expect(ids(await historial(repartidor.token, '?busqueda=%20zuniga%20historial%20'))).toEqual([
        empateB.id,
        empateA.id,
        antiguo.id,
      ]);
      expect(
        ids(await historial(repartidor.token, `?busqueda=${encodeURIComponent('052 7777')}`)),
      ).toEqual([deOrtizPago.id]);
      expect(await historial(repartidor.token, '?busqueda=%20%20')).toEqual(await historial());
      expect(await historial(repartidor.token, '?busqueda=nadie%20coincide')).toMatchObject({
        pagos: [],
        total: 0,
        totalPaginas: 0,
      });

      const primera = await historial(repartidor.token, '?busqueda=zuniga&porPagina=2');
      const segunda = await historial(repartidor.token, '?busqueda=zuniga&porPagina=2&pagina=2');
      expect(ids(primera)).toEqual([empateB.id, empateA.id]);
      expect(ids(segunda)).toEqual([antiguo.id]);
      expect(segunda).toMatchObject({ total: 3, pagina: 2, porPagina: 2, totalPaginas: 2 });
      await consultarHistorial(repartidor.token, `?busqueda=${'a'.repeat(101)}`).expect(400);
      await consultarHistorial(repartidor.token, '?porPagina=51').expect(400);
      await consultarHistorial(repartidor.token, '?pagina=0').expect(400);
      await consultarHistorial(repartidor.token, '?repartidorId=1').expect(400);
    });

    it('filtra por medio y estado antes de contar y paginar, con los estados de la api', async function () {
      const factura = await crearFactura({ repartidorId: repartidor.id });
      const transferenciaPendiente = await crearPago(factura.id, {
        medio: 'transferencia',
        fecha: new Date('2026-11-06T12:00:00.000Z'),
      });
      const transferenciaPendienteB = await crearPago(factura.id, {
        medio: 'transferencia',
        fecha: new Date('2026-11-05T12:00:00.000Z'),
      });
      const transferenciaPendienteC = await crearPago(factura.id, {
        medio: 'transferencia',
        fecha: new Date('2026-11-04T12:00:00.000Z'),
      });
      const transferenciaConfirmada = await crearPago(factura.id, {
        medio: 'transferencia',
        estado: 'confirmado',
        fecha: new Date('2026-11-03T12:00:00.000Z'),
      });
      const efectivoPendiente = await crearPago(factura.id, {
        fecha: new Date('2026-11-02T12:00:00.000Z'),
      });
      const efectivoCuadrado = await crearPago(factura.id, {
        estado: 'cuadrado',
        fecha: new Date('2026-11-01T12:00:00.000Z'),
      });

      expect(ids(await historial())).toEqual([
        transferenciaPendiente.id,
        transferenciaPendienteB.id,
        transferenciaPendienteC.id,
        transferenciaConfirmada.id,
        efectivoPendiente.id,
        efectivoCuadrado.id,
      ]);
      const pendientes = await historial(repartidor.token, '?medio=transferencia&estado=pendiente');
      expect(ids(pendientes)).toEqual([
        transferenciaPendiente.id,
        transferenciaPendienteB.id,
        transferenciaPendienteC.id,
      ]);
      expect(
        pendientes.pagos.every(function (pago) {
          return pago.medio === 'transferencia' && pago.estado === 'pendiente';
        }),
      ).toBe(true);
      expect(ids(await historial(repartidor.token, '?estado=pendiente'))).toEqual([
        transferenciaPendiente.id,
        transferenciaPendienteB.id,
        transferenciaPendienteC.id,
        efectivoPendiente.id,
      ]);
      expect(ids(await historial(repartidor.token, '?estado=confirmado'))).toEqual([
        transferenciaConfirmada.id,
      ]);
      const cuadrados = await historial(repartidor.token, '?estado=cuadrado');
      expect(ids(cuadrados)).toEqual([efectivoCuadrado.id]);
      expect(cuadrados.pagos[0].estado).toBe('cuadrado');
      expect(ids(await historial(repartidor.token, '?medio=efectivo'))).toEqual([
        efectivoPendiente.id,
        efectivoCuadrado.id,
      ]);

      const primera = await historial(
        repartidor.token,
        '?medio=transferencia&estado=pendiente&porPagina=2',
      );
      const segunda = await historial(
        repartidor.token,
        '?medio=transferencia&estado=pendiente&porPagina=2&pagina=2',
      );
      expect(ids(primera)).toEqual([transferenciaPendiente.id, transferenciaPendienteB.id]);
      expect(ids(segunda)).toEqual([transferenciaPendienteC.id]);
      expect(segunda).toMatchObject({ total: 3, pagina: 2, porPagina: 2, totalPaginas: 2 });
    });

    it('los filtros conservan el alcance, los permisos y la búsqueda', async function () {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      const cliente = await crearCliente('Cliente Filtro Historial', '8888');
      const propia = await crearFactura({ repartidorId: repartidor.id, clienteId: cliente.id });
      const ajena = await crearFactura({ repartidorId: otro.id, clienteId: cliente.id });
      const anulada = await crearFactura({
        repartidorId: repartidor.id,
        clienteId: cliente.id,
        estadoFactura: 'anulada',
      });
      const propio = await crearPago(propia.id, { medio: 'transferencia' });
      const ajeno = await crearPago(ajena.id, { medio: 'transferencia', recibidoPorId: otro.id });
      await crearPago(anulada.id, { medio: 'transferencia' });
      await crearPago(propia.id, { medio: 'transferencia', estado: 'confirmado' });
      const filtro = '?medio=transferencia&estado=pendiente&busqueda=filtro%20historial';

      expect(ids(await historial(repartidor.token, filtro))).toEqual([propio.id]);
      expect(ids(await historial(tokenEncargada, filtro)).sort(ascendente)).toEqual(
        [propio.id, ajeno.id].sort(ascendente),
      );
      expect((await historial(tokenEncargada, filtro)).total).toBe(2);
      await consultarHistorial(tokenEmpacador, filtro).expect(403);
      await consultarHistorial(tokenCliente, filtro).expect(403);
    });

    it.each([
      [
        'un medio no permitido',
        '?medio=cheque',
        'El medio de pago debe ser efectivo o transferencia',
      ],
      [
        'un estado no permitido',
        '?estado=anulado',
        'El estado del pago debe ser pendiente, confirmado o cuadrado',
      ],
      [
        'un estado con mayúsculas',
        '?estado=Pendiente',
        'El estado del pago debe ser pendiente, confirmado o cuadrado',
      ],
      [
        'un medio repetido',
        '?medio=efectivo&medio=transferencia',
        'El medio de pago debe ser efectivo o transferencia',
      ],
    ])('rechaza %s', async function (_caso, consulta, mensaje) {
      const respuesta = await consultarHistorial(repartidor.token, consulta).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
    });

    it('con solo pagos.confirmar consulta únicamente las transferencias pendientes de todos', async function () {
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      const confirma = await crearUsuarioPrueba('500', 'empacador');
      await ajustarPermiso(confirma.id, 'pagos.confirmar', 'concedido');
      const propia = await crearFactura({ repartidorId: repartidor.id });
      const ajena = await crearFactura({ repartidorId: otro.id });
      const anulada = await crearFactura({ repartidorId: otro.id, estadoFactura: 'anulada' });
      const pendienteA = await crearPago(propia.id, {
        medio: 'transferencia',
        fecha: new Date('2026-11-04T12:00:00.000Z'),
      });
      const pendienteB = await crearPago(ajena.id, {
        medio: 'transferencia',
        recibidoPorId: otro.id,
        fecha: new Date('2026-11-03T12:00:00.000Z'),
      });
      const creados = new Set([pendienteA.id, pendienteB.id]);
      await crearPago(propia.id, { medio: 'transferencia', estado: 'confirmado' });
      await crearPago(ajena.id, { recibidoPorId: otro.id });
      const deAnulada = await crearPago(anulada.id, { medio: 'transferencia' });
      creados.add(deAnulada.id);

      for (const consulta of [
        '',
        '?medio=transferencia',
        '?estado=pendiente',
        '?medio=efectivo&estado=pendiente',
        '?medio=transferencia&estado=confirmado',
      ]) {
        const respuesta = await consultarHistorial(confirma.token, consulta).expect(403);
        expect((respuesta.body as { message: string }).message).toBe(
          'No tienes permiso para realizar esta acción',
        );
      }
      const filtro = '?medio=transferencia&estado=pendiente&porPagina=50';
      const resultado = await historial(confirma.token, filtro);
      expect(
        ids(resultado).filter(function (id) {
          return creados.has(id);
        }),
      ).toEqual([pendienteA.id, pendienteB.id]);
      expect(
        resultado.pagos.every(function (pago) {
          return pago.medio === 'transferencia' && pago.estado === 'pendiente';
        }),
      ).toBe(true);

      await ajustarPermiso(repartidor.id, 'pagos.confirmar', 'concedido');
      expect(
        ids(await historial(repartidor.token, filtro)).filter(function (id) {
          return creados.has(id);
        }),
      ).toEqual([pendienteA.id, pendienteB.id]);
      expect(ids(await historial(repartidor.token, '?estado=pendiente'))).toEqual([pendienteA.id]);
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
          totalAbonado: 0,
          puedeRegistrarCobro: true,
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

  describe('búsqueda por cliente', function () {
    function crearCliente(nombre: string, sufijo: string, activo = true) {
      return prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          nombre,
          telefono: `${PREFIJO_CLIENTE}${sufijo}`,
          direccion: `Dirección privada ${sufijo}`,
          activo,
        },
      });
    }

    function buscar(token: string, busqueda: string, extra = '') {
      return pagina(token, `?busqueda=${encodeURIComponent(busqueda)}${extra}`);
    }

    async function preparar() {
      const zuniga = await crearCliente('Ferretería Zuniga Norte', '1234');
      const ortiz = await crearCliente('Tienda Ortiz', '5678');
      const zunigaA = await crearFactura({
        repartidorId: repartidor.id,
        clienteId: zuniga.id,
        saldo: '0.10',
      });
      const zunigaB = await crearFactura({
        repartidorId: repartidor.id,
        clienteId: zuniga.id,
        saldo: '0.20',
      });
      const ortizA = await crearFactura({
        repartidorId: repartidor.id,
        clienteId: ortiz.id,
        saldo: '500',
        fecha: new Date(Date.now() - 10 * 86_400_000),
      });
      return { zuniga, ortiz, zunigaA, zunigaB, ortizA };
    }

    it('encuentra por parte del nombre sin distinguir mayúsculas y recorta espacios', async function () {
      const { zunigaA, zunigaB } = await preparar();

      for (const busqueda of ['zuNIGA', '  ga No  ', 'Ferretería Zuniga Norte']) {
        const resultado = await buscar(repartidor.token, busqueda);

        expect(numeros(resultado.facturas)).toEqual([zunigaA.numero, zunigaB.numero]);
        expect(resultado.total).toBe(2);
        expect(resultado.resumen.totalPorCobrar).toBe(0.3);
        expect(resultado.resumen.antiguedadPromedioDias).toBe(0);
      }
    });

    it('encuentra por parte del teléfono, con o sin separadores, sin devolver el teléfono', async function () {
      const { zuniga, ortizA } = await preparar();

      for (const busqueda of ['0525678', '052 5678', '(399) 0052-5678']) {
        const respuesta = await consultar(
          repartidor.token,
          `?busqueda=${encodeURIComponent(busqueda)}`,
        ).expect(200);
        const resultado = respuesta.body as PaginaFacturasPorCobrar;

        expect(numeros(resultado.facturas)).toEqual([ortizA.numero]);
        expect(resultado.resumen.totalPorCobrar).toBe(500);
        expect(resultado.resumen.antiguedadPromedioDias).toBe(10);
        expect(respuesta.text).not.toContain(PREFIJO_CLIENTE);
        expect(respuesta.text).not.toContain('Dirección privada');
        expect(buscarClaves(respuesta.body, /telefono|direccion/i)).toEqual([]);
      }
      expect(zuniga.telefono).toContain(PREFIJO_CLIENTE);
    });

    it('un texto que no es teléfono no busca por los dígitos del teléfono', async function () {
      await preparar();

      const resultado = await buscar(repartidor.token, 'Calle 5678');

      expect(resultado.facturas).toEqual([]);
      expect(resultado.total).toBe(0);
    });

    it('una búsqueda vacía o solo con espacios equivale a no enviarla', async function () {
      await preparar();
      const sinBusqueda = await pagina(repartidor.token);

      for (const consulta of ['?busqueda=', '?busqueda=%20%20%20']) {
        expect(await pagina(repartidor.token, consulta)).toEqual(sinBusqueda);
      }
      expect(sinBusqueda.total).toBe(3);
    });

    it('pagina el resultado filtrado y el resumen cubre todas sus páginas', async function () {
      const { zuniga, zunigaA, zunigaB } = await preparar();
      const zunigaC = await crearFactura({
        repartidorId: repartidor.id,
        clienteId: zuniga.id,
        saldo: '7.07',
      });

      const primera = await buscar(repartidor.token, 'zuniga', '&porPagina=2');
      const segunda = await buscar(repartidor.token, 'zuniga', '&porPagina=2&pagina=2');

      expect(numeros(primera.facturas)).toEqual([zunigaA.numero, zunigaB.numero]);
      expect(numeros(segunda.facturas)).toEqual([zunigaC.numero]);
      for (const resultado of [primera, segunda]) {
        expect(resultado).toMatchObject({
          total: 3,
          porPagina: 2,
          totalPaginas: 2,
          resumen: { totalPorCobrar: 7.37, antiguedadPromedioDias: 0 },
        });
      }
    });

    it('sin coincidencias devuelve una página vacía con resumen en cero', async function () {
      await preparar();

      expect(await buscar(repartidor.token, 'no existe ningún cliente así')).toEqual({
        facturas: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
        resumen: { totalPorCobrar: 0, antiguedadPromedioDias: null },
      });
    });

    it('respeta el alcance: el repartidor solo ve las suyas y la vista global las de todos', async function () {
      const { zuniga, zunigaA, zunigaB } = await preparar();
      const otro = await crearUsuarioPrueba('200', 'distribuidor');
      const ajena = await crearFactura({ repartidorId: otro.id, clienteId: zuniga.id, saldo: 9 });
      const inactivo = await crearCliente('Zuniga Inactivo', '9999', false);
      const deInactivo = await crearFactura({
        repartidorId: otro.id,
        clienteId: inactivo.id,
        saldo: 1,
      });
      await crearFactura({
        repartidorId: repartidor.id,
        clienteId: zuniga.id,
        estadoFactura: 'anulada',
      });

      const propio = await buscar(repartidor.token, 'zuniga');
      const global = await buscar(tokenEncargada, 'zuniga');

      expect(numeros(propio.facturas)).toEqual([zunigaA.numero, zunigaB.numero]);
      expect(propio.resumen.totalPorCobrar).toBe(0.3);
      expect(numeros(global.facturas).sort()).toEqual(
        [zunigaA.numero, zunigaB.numero, ajena.numero, deInactivo.numero].sort(),
      );
      expect(global.total).toBe(4);
      expect(global.resumen.totalPorCobrar).toBe(10.3);
    });

    it.each([
      [
        'más de 100 caracteres',
        `?busqueda=${'a'.repeat(101)}`,
        'La búsqueda no puede tener más de 100 caracteres',
      ],
      ['un arreglo', '?busqueda=a&busqueda=b', 'La búsqueda debe ser un texto'],
    ])('rechaza una búsqueda con %s', async function (_caso, consulta, mensaje) {
      const respuesta = await consultar(repartidor.token, consulta).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
    });

    it('acepta exactamente 100 caracteres', async function () {
      await consultar(repartidor.token, `?busqueda=${'a'.repeat(100)}`).expect(200);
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
