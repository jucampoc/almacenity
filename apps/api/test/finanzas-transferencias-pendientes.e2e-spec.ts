import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoFactura,
  MedioPago,
  PaginaTransferenciasPendientes,
  Permiso,
  RespuestaInicioSesion,
  Rol,
  TransferenciaPendiente,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { limpiarExcepciones } from './excepciones-prueba';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-transferencias-1';
const PREFIJO_TELEFONO = '3990020';
const RUTA = '/api/finanzas/cobros/transferencias-pendientes';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_PAGINA = 'La página debe ser un número entero mayor o igual a 1';
const MENSAJE_POR_PAGINA = 'El tamaño de página debe ser un número entero entre 1 y 50';

interface DatosPago {
  medio?: MedioPago;
  confirmado?: boolean;
  monto?: string | number;
  fecha?: Date;
  recibidoPorId?: number;
  saldo?: string | number;
  estadoFactura?: EstadoFactura;
}

describe('Transferencias pendientes de confirmar (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idDistribuidor: number;
  let idCliente: number;
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(token = tokenEncargada, consulta = '') {
    return request(app.getHttpServer())
      .get(`${RUTA}${consulta}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function pagina(token = tokenEncargada, consulta = '') {
    return (await consultar(token, consulta).expect(200)).body as PaginaTransferenciasPendientes;
  }

  function ids(transferencias: TransferenciaPendiente[]) {
    return transferencias.map(function (transferencia) {
      return transferencia.id;
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Transferencias e2e ${sufijo}`,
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

  async function crearPago(datos: DatosPago = {}) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: idDistribuidor,
        total: 100000,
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
        total: 100000,
        saldo: datos.saldo ?? 100000,
        estado: datos.estadoFactura ?? 'pendiente',
      },
    });
    const confirmado = datos.confirmado ?? false;
    const pago = await prisma.pago.create({
      data: {
        facturaId: factura.id,
        monto: datos.monto ?? 30000,
        medio: datos.medio ?? 'transferencia',
        recibidoPorId: datos.recibidoPorId ?? idDistribuidor,
        confirmado,
        confirmadoPorId: confirmado ? idEncargada : null,
        fecha: datos.fecha,
      },
    });
    return { id: pago.id, facturaNumero: factura.numero, pedidoNumero: pedido.numero };
  }

  async function limpiar() {
    const idsPedidos = [...pedidos];
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: idsPedidos } } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: idsPedidos } } });
    await prisma.pedido.deleteMany({ where: { id: { in: idsPedidos } } });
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
    idDistribuidor = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000003' } }))
      .id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño, la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await pagina(tokenDueno);
      await pagina(tokenEncargada);
      await pagina(desarrollador.token);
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
    ])('el %s sin pagos.confirmar recibe 403 sin datos', async function (_rol, token) {
      await crearPago({ monto: '76543.21' });

      const respuesta = await consultar(token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('76543');
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('quitar pagos.confirmar retira el acceso y concederlo lo da, con el mismo token', async function () {
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      const distribuidor = await crearUsuarioPrueba('003', 'distribuidor');
      await consultar(encargada.token).expect(200);
      await consultar(distribuidor.token).expect(403);

      await ajustarPermiso(encargada.id, 'pagos.confirmar', 'quitado');
      await ajustarPermiso(distribuidor.id, 'pagos.confirmar', 'concedido');

      await consultar(encargada.token).expect(403);
      await consultar(distribuidor.token).expect(200);
    });
  });

  describe('inclusión y exclusión', function () {
    it('excluye las transferencias de facturas anuladas sin cambiarlas', async function () {
      const vigente = await crearPago();
      const anulada = await crearPago({ estadoFactura: 'anulada' });
      const antes = await prisma.pago.findUniqueOrThrow({ where: { id: anulada.id } });

      const resultado = await pagina();

      expect(ids(resultado.transferencias)).toEqual([vigente.id]);
      expect(resultado.total).toBe(1);
      expect(await prisma.pago.findUniqueOrThrow({ where: { id: anulada.id } })).toEqual(antes);
    });

    it('devuelve solo transferencias sin confirmar, de cualquier repartidor', async function () {
      const otro = await crearUsuarioPrueba('010', 'distribuidor');
      const propia = await crearPago();
      const deOtro = await crearPago({ recibidoPorId: otro.id });
      const efectivo = await crearPago({ medio: 'efectivo' });
      const confirmada = await crearPago({ confirmado: true });
      const efectivoConfirmado = await crearPago({ medio: 'efectivo', confirmado: true });

      const resultado = await pagina();

      expect(ids(resultado.transferencias).sort()).toEqual([propia.id, deOtro.id].sort());
      expect(resultado.total).toBe(2);
      for (const excluido of [efectivo, confirmada, efectivoConfirmado]) {
        expect(ids(resultado.transferencias)).not.toContain(excluido.id);
      }
    });

    it('muestra el saldo actual de la factura, sin descontar la transferencia pendiente', async function () {
      const pago = await crearPago({ saldo: '45000.55', monto: '20000.25' });
      await prisma.factura.updateMany({
        where: { numero: pago.facturaNumero },
        data: { saldo: '40000.10' },
      });

      const [transferencia] = (await pagina()).transferencias;

      expect(transferencia).toMatchObject({
        id: pago.id,
        monto: 20000.25,
        factura: { numero: pago.facturaNumero, saldo: 40000.1 },
      });
    });

    it('sin transferencias pendientes devuelve una página vacía', async function () {
      await crearPago({ medio: 'efectivo' });
      await crearPago({ confirmado: true });

      expect(await pagina()).toEqual({
        transferencias: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
      });
    });
  });

  describe('privacidad', function () {
    it('devuelve solo id, monto, fecha, quién lo recibió, factura con saldo, pedido y cliente', async function () {
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const distribuidor = await prisma.usuario.findUniqueOrThrow({
        where: { id: idDistribuidor },
      });
      const fecha = new Date('2026-11-15T14:20:00.000Z');
      const pago = await crearPago({ monto: 30000, fecha, saldo: 70000 });

      const respuesta = await consultar().expect(200);
      const cuerpo = respuesta.body as PaginaTransferenciasPendientes;

      expect(Object.keys(cuerpo).sort()).toEqual([
        'pagina',
        'porPagina',
        'total',
        'totalPaginas',
        'transferencias',
      ]);
      expect(cuerpo.transferencias).toEqual([
        {
          id: pago.id,
          monto: 30000,
          fecha: fecha.toISOString(),
          recibidoPor: { id: idDistribuidor, nombre: distribuidor.nombre },
          factura: { numero: pago.facturaNumero, saldo: 70000 },
          pedido: { numero: pago.pedidoNumero },
          cliente: { nombre: cliente.nombre },
        },
      ]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      expect(respuesta.text).not.toContain(distribuidor.telefono);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          cuerpo.transferencias,
          /telefono|direccion|precio|medio|confirmad|cuadre|origen|clave|estado|total$/i,
        ),
      ).toEqual([]);
    });
  });

  describe('orden y paginación', function () {
    async function crearVarias() {
      const tarde = await crearPago({ fecha: new Date('2026-11-12T10:00:00.000Z') });
      const temprano = await crearPago({ fecha: new Date('2026-11-10T10:00:00.000Z') });
      const empateA = await crearPago({ fecha: new Date('2026-11-11T10:00:00.000Z') });
      const empateB = await crearPago({ fecha: new Date('2026-11-11T10:00:00.000Z') });
      const ultimo = await crearPago({ fecha: new Date('2026-11-13T10:00:00.000Z') });
      return [temprano.id, empateA.id, empateB.id, tarde.id, ultimo.id];
    }

    it('ordena de la más antigua a la más reciente, con id como desempate', async function () {
      const esperado = await crearVarias();

      const resultado = await pagina();

      expect(ids(resultado.transferencias)).toEqual(esperado);
      expect(resultado).toMatchObject({ total: 5, pagina: 1, porPagina: 20, totalPaginas: 1 });
    });

    it('pagina con pagina y porPagina conservando el orden', async function () {
      const esperado = await crearVarias();

      const primera = await pagina(tokenEncargada, '?porPagina=2');
      const segunda = await pagina(tokenEncargada, '?pagina=2&porPagina=2');
      const tercera = await pagina(tokenEncargada, '?pagina=3&porPagina=2');
      const fuera = await pagina(tokenEncargada, '?pagina=4&porPagina=2');

      expect(ids(primera.transferencias)).toEqual(esperado.slice(0, 2));
      expect(ids(segunda.transferencias)).toEqual(esperado.slice(2, 4));
      expect(ids(tercera.transferencias)).toEqual(esperado.slice(4));
      expect(fuera.transferencias).toEqual([]);
      for (const [resultado, numero] of [
        [primera, 1],
        [segunda, 2],
        [tercera, 3],
        [fuera, 4],
      ] as const) {
        expect(resultado).toMatchObject({
          total: 5,
          pagina: numero,
          porPagina: 2,
          totalPaginas: 3,
        });
      }
    });

    it('acepta porPagina 50', async function () {
      expect((await pagina(tokenEncargada, '?porPagina=50')).porPagina).toBe(50);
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
      const respuesta = await consultar(tokenEncargada, `?${consulta}`).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
    });

    it('rechaza filtros no soportados', async function () {
      await consultar(tokenEncargada, '?medio=efectivo').expect(400);
    });
  });
});
