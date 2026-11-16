import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoPedido,
  PedidoEntrega,
  Permiso,
  RespuestaInicioSesion,
  Rol,
  TableroDespacho,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-despacho-1';
const PREFIJO_TELEFONO = '3990017';
const RUTA = '/api/ventas/entregas/despacho';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

interface DatosPedido {
  estado: EstadoPedido;
  distribuidorId?: number | null;
  creadoEn?: Date;
}

describe('Despacho de entregas (e2e)', function () {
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

  function consultar(token = tokenEncargada) {
    return request(app.getHttpServer()).get(RUTA).set('Authorization', `Bearer ${token}`);
  }

  async function despacho(token = tokenEncargada) {
    return (await consultar(token).expect(200)).body as TableroDespacho;
  }

  function propios(lista: PedidoEntrega[]) {
    return lista.filter(function (pedido) {
      return numerosCreados.includes(pedido.numero);
    });
  }

  function numerosDe(lista: PedidoEntrega[]) {
    return propios(lista).map(function (pedido) {
      return pedido.numero;
    });
  }

  function idsRepartidores(tablero: TableroDespacho) {
    return tablero.repartidores.map(function (repartidor) {
      return repartidor.id;
    });
  }

  const numerosCreados: number[] = [];

  async function crearPedido(datos: DatosPedido) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: datos.estado,
        distribuidorId: datos.distribuidorId ?? null,
        total: 9876.54 * 2 + 22000,
        nota: 'Portón verde',
        creadoEn: datos.creadoEn,
        detalles: {
          create: [
            {
              varianteId: varianteSimple,
              cantidad: 2,
              precioUnitario: '9876.54',
              costoUnitario: '4321.98',
            },
            { varianteId: varianteAzul, cantidad: 1, precioUnitario: 22000, costoUnitario: 14000 },
          ],
        },
      },
    });
    pedidos.add(pedido.id);
    numerosCreados.push(pedido.numero);
    return pedido;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol, activo = true) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Despacho e2e ${sufijo}`,
        telefono,
        rol,
        activo,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      token: activo ? await entrar(telefono, CONTRASENA_PRUEBA) : '',
    };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function limpiar() {
    const ids = [...pedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    numerosCreados.length = 0;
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
      ],
      [
        'encargada',
        function () {
          return tokenEncargada;
        },
      ],
    ])('el %s accede con entregas.asignar por defecto', async function (_rol, token) {
      const tablero = await despacho(token());

      expect(Object.keys(tablero).sort()).toEqual(['asignados', 'repartidores', 'sinAsignar']);
    });

    it('el desarrollador accede', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await despacho(desarrollador.token);
    });

    it.each([
      [
        'distribuidor, aunque gestiona entregas',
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
    ])('el %s recibe 403', async function (_rol, token) {
      const respuesta = await consultar(token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin token responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('a una encargada sin entregas.asignar le responde 403 desde la siguiente petición', async function () {
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      await despacho(encargada.token);

      await ajustarPermiso(encargada.id, 'entregas.asignar', 'quitado');

      await consultar(encargada.token).expect(403);
    });

    it('un distribuidor con entregas.asignar concedido accede', async function () {
      const distribuidor = await crearUsuarioPrueba('003', 'distribuidor');
      await consultar(distribuidor.token).expect(403);

      await ajustarPermiso(distribuidor.id, 'entregas.asignar', 'concedido');

      await despacho(distribuidor.token);
    });

    it('entregas.asignar no abre el tablero del repartidor', async function () {
      await request(app.getHttpServer())
        .get('/api/ventas/entregas')
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .expect(403);
    });
  });

  describe('alcance de pedidos', function () {
    it('separa empacados sin repartidor de los asignados empacados o en reparto y excluye los demás', async function () {
      const otro = await crearUsuarioPrueba('010', 'distribuidor');
      const libre = await crearPedido({ estado: 'empacado' });
      const aceptado = await crearPedido({ estado: 'empacado', distribuidorId: idDistribuidor });
      const enReparto = await crearPedido({ estado: 'en_reparto', distribuidorId: otro.id });
      const repartoSinRepartidor = await crearPedido({ estado: 'en_reparto' });
      const entregado = await crearPedido({ estado: 'entregado', distribuidorId: otro.id });
      const canceladoAsignado = await crearPedido({
        estado: 'cancelado',
        distribuidorId: idDistribuidor,
      });
      const cancelado = await crearPedido({ estado: 'cancelado' });
      const pendiente = await crearPedido({ estado: 'pendiente' });
      const facturado = await crearPedido({ estado: 'facturado' });

      const tablero = await despacho();

      expect(numerosDe(tablero.sinAsignar)).toEqual([libre.numero]);
      expect(numerosDe(tablero.asignados)).toEqual([aceptado.numero, enReparto.numero]);
      const visibles = [...numerosDe(tablero.sinAsignar), ...numerosDe(tablero.asignados)];
      for (const excluido of [
        repartoSinRepartidor,
        entregado,
        canceladoAsignado,
        cancelado,
        pendiente,
        facturado,
      ]) {
        expect(visibles).not.toContain(excluido.numero);
      }
    });

    it('incluye el repartidor de cada pedido asignado con id y nombre', async function () {
      const otro = await crearUsuarioPrueba('011', 'distribuidor');
      const aceptado = await crearPedido({ estado: 'empacado', distribuidorId: idDistribuidor });
      const enReparto = await crearPedido({ estado: 'en_reparto', distribuidorId: otro.id });

      const tablero = await despacho();
      const porNumero = new Map(
        propios(tablero.asignados).map(function (pedido) {
          return [pedido.numero, pedido];
        }),
      );

      expect(
        tablero.asignados.every(function (pedido) {
          return Object.keys(pedido.repartidor).sort().join() === 'id,nombre';
        }),
      ).toBe(true);
      expect(porNumero.get(aceptado.numero)).toMatchObject({
        estado: 'empacado',
        repartidor: { id: idDistribuidor, nombre: 'Distribuidor de prueba' },
      });
      expect(porNumero.get(enReparto.numero)).toMatchObject({
        estado: 'en_reparto',
        repartidor: { id: otro.id, nombre: otro.nombre },
      });
      expect(
        propios(tablero.sinAsignar).some(function (pedido) {
          return 'repartidor' in pedido;
        }),
      ).toBe(false);
    });

    it('ordena por fecha de creación y devuelve cliente, indicaciones y líneas sin precios ni costos', async function () {
      const reciente = await crearPedido({
        estado: 'empacado',
        creadoEn: new Date('2026-11-10T15:00:00.000Z'),
      });
      const antiguo = await crearPedido({
        estado: 'empacado',
        creadoEn: new Date('2026-11-01T15:00:00.000Z'),
      });

      const respuesta = await consultar().expect(200);
      const tablero = respuesta.body as TableroDespacho;

      expect(numerosDe(tablero.sinAsignar)).toEqual([antiguo.numero, reciente.numero]);
      const pedido = propios(tablero.sinAsignar)[0];
      expect(pedido).toMatchObject({
        estado: 'empacado',
        fecha: '2026-11-01T15:00:00.000Z',
        fechaEntrega: null,
        nota: 'Portón verde',
        cliente: { id: idCliente, nombre: 'Tienda La Esquina', telefono: '3000000101' },
      });
      expect(
        pedido.lineas.map(function (linea) {
          return [linea.codigo, linea.variante, linea.cantidad];
        }),
      ).toEqual([
        ['P-001', null, 2],
        ['P-007', 'Azul', 1],
      ]);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(buscarClaves(respuesta.body, /precio|total|subtotal|credito|saldo/i)).toEqual([]);
    });

    it('no cambia estados ni asignaciones', async function () {
      const libre = await crearPedido({ estado: 'empacado' });
      const asignado = await crearPedido({ estado: 'en_reparto', distribuidorId: idDistribuidor });
      const ids = [libre.id, asignado.id];
      const antes = await prisma.pedido.findMany({
        where: { id: { in: ids } },
        select: { id: true, estado: true, distribuidorId: true, actualizadoEn: true },
        orderBy: { id: 'asc' },
      });

      await despacho();
      await despacho(tokenDueno);

      const despues = await prisma.pedido.findMany({
        where: { id: { in: ids } },
        select: { id: true, estado: true, distribuidorId: true, actualizadoEn: true },
        orderBy: { id: 'asc' },
      });
      expect(despues).toEqual(antes);
    });
  });

  describe('elegibilidad de repartidores', function () {
    it('incluye al distribuidor activo con solo id y nombre y excluye roles sin entregas.gestionar', async function () {
      const tablero = await despacho();
      const semilla = await prisma.usuario.findMany({
        where: {
          telefono: {
            in: [
              process.env.SEMILLA_DUENO_TELEFONO as string,
              '3000000001',
              '3000000002',
              '3000000004',
            ],
          },
        },
        select: { id: true },
      });

      expect(tablero.repartidores).toContainEqual({
        id: idDistribuidor,
        nombre: 'Distribuidor de prueba',
      });
      expect(
        tablero.repartidores.every(function (repartidor) {
          return Object.keys(repartidor).sort().join() === 'id,nombre';
        }),
      ).toBe(true);
      expect(semilla).toHaveLength(4);
      for (const usuario of semilla) {
        expect(idsRepartidores(tablero)).not.toContain(usuario.id);
      }
    });

    it('excluye a los usuarios inactivos aunque tengan entregas.gestionar', async function () {
      const activo = await crearUsuarioPrueba('020', 'distribuidor');
      const inactivo = await crearUsuarioPrueba('021', 'distribuidor', false);

      const ids = idsRepartidores(await despacho());

      expect(ids).toContain(activo.id);
      expect(ids).not.toContain(inactivo.id);
    });

    it('excluye al distribuidor al que se le quitó entregas.gestionar', async function () {
      const distribuidor = await crearUsuarioPrueba('022', 'distribuidor');
      expect(idsRepartidores(await despacho())).toContain(distribuidor.id);

      await ajustarPermiso(distribuidor.id, 'entregas.gestionar', 'quitado');

      expect(idsRepartidores(await despacho())).not.toContain(distribuidor.id);
    });

    it('incluye a otro rol con entregas.gestionar concedido', async function () {
      const empacador = await crearUsuarioPrueba('023', 'empacador');
      expect(idsRepartidores(await despacho())).not.toContain(empacador.id);

      await ajustarPermiso(empacador.id, 'entregas.gestionar', 'concedido');

      expect((await despacho()).repartidores).toContainEqual({
        id: empacador.id,
        nombre: empacador.nombre,
      });
    });

    it('incluye al desarrollador activo, que tiene todos los permisos', async function () {
      const desarrollador = await crearUsuarioPrueba('024', 'desarrollador');

      expect(idsRepartidores(await despacho())).toContain(desarrollador.id);
    });

    it('un permiso distinto concedido no vuelve elegible a un usuario', async function () {
      const empacador = await crearUsuarioPrueba('025', 'empacador');
      await ajustarPermiso(empacador.id, 'entregas.asignar', 'concedido');

      expect(idsRepartidores(await despacho())).not.toContain(empacador.id);
    });
  });
});
