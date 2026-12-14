import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoPedido,
  PaginaPedidosEmpleado,
  Permiso,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { buscarClaves, clavesConCosto } from './detector-claves';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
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
const CONTRASENA_PRUEBA = 'clave-pedidos-1';
const PREFIJO_TELEFONO = '3990007';
const RUTA = '/api/ventas/pedidos';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const CODIGOS = ['P-001', 'P-002'];

interface Linea {
  varianteId: number;
  precio: number;
  respaldo: { stockActual: number; stockReservado: number };
}

describe('Listado de pedidos del personal (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idDistribuidor: number;
  let idClienteA: number;
  let idClienteB: number;
  const lineas: Linea[] = [];
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  async function crearPedido(
    clienteId: number,
    token = tokenEncargada,
    cantidades: number[] = [1],
  ): Promise<number> {
    const creado = await como(token, 'post', `${RUTA}/por-cliente`)
      .send({
        clienteId,
        lineas: cantidades.map(function (cantidad, indice) {
          return {
            varianteId: lineas[indice].varianteId,
            cantidad,
            precioEsperado: lineas[indice].precio,
          };
        }),
        claveIdempotencia: randomUUID(),
      })
      .expect(201);
    const { id, numero } = creado.body as { id: number; numero: number };
    idsPedidos.add(id);
    return numero;
  }

  function actualizar(numero: number, data: { estado?: EstadoPedido; creadoEn?: Date }) {
    return prisma.pedido.update({
      where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero } },
      data,
    });
  }

  async function consultar(consulta = '', token = tokenEncargada) {
    const respuesta = await como(token, 'get', `${RUTA}${consulta}`).expect(200);
    return respuesta.body as PaginaPedidosEmpleado;
  }

  async function numeros(consulta: string, token = tokenEncargada) {
    const separador = consulta ? `${consulta}&` : '?';
    const { pedidos } = await consultar(`${separador}porPagina=50`, token);
    return pedidos.map(function (pedido) {
      return pedido.numero;
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Pedidos e2e ${sufijo}`,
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

  async function limpiarUsuarios() {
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
    await limpiarUsuarios();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idDistribuidor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000003') })
    ).id;
    idClienteA = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    idClienteB = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000102' } })).id;
    for (const codigo of CODIGOS) {
      const variante = await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo } },
        orderBy: { id: 'asc' },
      });
      const vigente = await prisma.precio.findFirstOrThrow({
        where: { producto: { codigo }, vigenteDesde: { lte: new Date() } },
        orderBy: { vigenteDesde: 'desc' },
      });
      lineas.push({
        varianteId: variante.id,
        precio: Number(vigente.precio),
        respaldo: { stockActual: variante.stockActual, stockReservado: variante.stockReservado },
      });
    }
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    for (const linea of lineas) {
      await prisma.variante.update({ where: { id: linea.varianteId }, data: linea.respaldo });
    }
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('contenido', function () {
    it('devuelve número, fecha, estado, cliente, total y resumen de líneas', async function () {
      const numero = await crearPedido(idClienteA, tokenEncargada, [3, 2]);

      const pagina = await consultar('?porPagina=50');

      const pedido = pagina.pedidos.find(function (actual) {
        return actual.numero === numero;
      });
      const fila = await prisma.pedido.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: numero } },
      });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idClienteA } });
      expect(pedido).toEqual({
        numero,
        fecha: fila.creadoEn.toISOString(),
        estado: 'pendiente',
        cliente: { id: idClienteA, nombre: cliente.nombre },
        total: 3 * lineas[0].precio + 2 * lineas[1].precio,
        unidades: 5,
        lineas: 2,
      });
    });

    it('no expone costos, teléfono, dirección ni datos internos del pedido', async function () {
      await crearPedido(idClienteA);
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idClienteA } });

      const respuesta = await como(tokenEncargada, 'get', `${RUTA}?porPagina=50`).expect(200);
      const { pedidos } = respuesta.body as PaginaPedidosEmpleado;

      expect(pedidos.length).toBeGreaterThan(0);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          pedidos,
          /telefono|direccion|tieneCuenta|creadoPor|clienteId|claveIdempotencia|nota|version|detalles/i,
        ),
      ).toEqual([]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      for (const pedido of pedidos) {
        expect(Object.keys(pedido).sort()).toEqual([
          'cliente',
          'estado',
          'fecha',
          'lineas',
          'numero',
          'total',
          'unidades',
        ]);
        expect(Object.keys(pedido.cliente).sort()).toEqual(['id', 'nombre']);
      }
    });

    it('consultar no modifica los pedidos', async function () {
      const numero = await crearPedido(idClienteA);
      const antes = await prisma.pedido.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: numero } },
      });

      await consultar('?porPagina=50');

      await expect(
        prisma.pedido.findUniqueOrThrow({
          where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: numero } },
        }),
      ).resolves.toEqual(antes);
    });
  });

  describe('filtros', function () {
    it('sin filtro de estado incluye todos los estados, también cancelados', async function () {
      const pendiente = await crearPedido(idClienteA);
      const cancelado = await crearPedido(idClienteA);
      await actualizar(cancelado, { estado: 'cancelado' });

      const lista = await numeros(`?clienteId=${idClienteA}`);

      expect(lista).toEqual(expect.arrayContaining([pendiente, cancelado]));
    });

    it('filtra por estado', async function () {
      const pendiente = await crearPedido(idClienteA);
      const entregado = await crearPedido(idClienteA);
      await actualizar(entregado, { estado: 'entregado' });

      const lista = await numeros('?estado=entregado');

      expect(lista).toContain(entregado);
      expect(lista).not.toContain(pendiente);
      const { pedidos } = await consultar('?estado=entregado&porPagina=50');
      for (const pedido of pedidos) {
        expect(pedido.estado).toBe('entregado');
      }
    });

    it('filtra por cliente', async function () {
      const deA = await crearPedido(idClienteA);
      const deB = await crearPedido(idClienteB);

      const lista = await numeros(`?clienteId=${idClienteB}`);

      expect(lista).toContain(deB);
      expect(lista).not.toContain(deA);
      const { pedidos } = await consultar(`?clienteId=${idClienteB}&porPagina=50`);
      for (const pedido of pedidos) {
        expect(pedido.cliente.id).toBe(idClienteB);
      }
    });

    it('un cliente inexistente devuelve una página vacía', async function () {
      await expect(consultar('?clienteId=99999999')).resolves.toEqual({
        pedidos: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
      });
    });

    it('el rango de fechas incluye sus extremos y usa días de Bogotá', async function () {
      const antes = await crearPedido(idClienteA);
      const inicio = await crearPedido(idClienteA);
      const fin = await crearPedido(idClienteA);
      const despues = await crearPedido(idClienteA);
      await actualizar(antes, { creadoEn: new Date('2025-03-10T04:59:59.999Z') });
      await actualizar(inicio, { creadoEn: new Date('2025-03-10T05:00:00.000Z') });
      await actualizar(fin, { creadoEn: new Date('2025-03-12T04:59:59.999Z') });
      await actualizar(despues, { creadoEn: new Date('2025-03-12T05:00:00.000Z') });

      await expect(numeros('?desde=2025-03-10&hasta=2025-03-11')).resolves.toEqual([fin, inicio]);
    });

    it('desde y hasta el mismo día cubren las 24 horas de Bogotá', async function () {
      const madrugada = await crearPedido(idClienteA);
      const noche = await crearPedido(idClienteA);
      const siguiente = await crearPedido(idClienteA);
      await actualizar(madrugada, { creadoEn: new Date('2025-03-20T05:00:00.000Z') });
      await actualizar(noche, { creadoEn: new Date('2025-03-21T04:59:59.999Z') });
      await actualizar(siguiente, { creadoEn: new Date('2025-03-21T05:00:00.000Z') });

      await expect(numeros('?desde=2025-03-20&hasta=2025-03-20')).resolves.toEqual([
        noche,
        madrugada,
      ]);
    });

    it('solo desde o solo hasta funcionan como límites abiertos', async function () {
      const viejo = await crearPedido(idClienteA);
      const nuevo = await crearPedido(idClienteA);
      await actualizar(viejo, { creadoEn: new Date('2001-01-01T15:00:00.000Z') });
      await actualizar(nuevo, { creadoEn: new Date('2001-01-02T15:00:00.000Z') });

      const desde = await numeros('?desde=2001-01-02');
      const hasta = await numeros('?hasta=2001-01-01');

      expect(desde).toContain(nuevo);
      expect(desde).not.toContain(viejo);
      expect(hasta).toContain(viejo);
      expect(hasta).not.toContain(nuevo);
    });

    it('combina estado, cliente y fechas', async function () {
      const objetivo = await crearPedido(idClienteA);
      const otroCliente = await crearPedido(idClienteB);
      const otroEstado = await crearPedido(idClienteA);
      const otraFecha = await crearPedido(idClienteA);
      for (const numero of [objetivo, otroCliente, otroEstado]) {
        await actualizar(numero, { creadoEn: new Date('2025-04-10T15:00:00.000Z') });
      }
      await actualizar(otraFecha, { creadoEn: new Date('2025-04-11T15:00:00.000Z') });
      for (const numero of [objetivo, otroCliente, otraFecha]) {
        await actualizar(numero, { estado: 'empacado' });
      }

      await expect(
        numeros(`?estado=empacado&clienteId=${idClienteA}&desde=2025-04-10&hasta=2025-04-10`),
      ).resolves.toEqual([objetivo]);
    });

    it.each([
      '?estado=abierto',
      '?estado=PENDIENTE',
      '?clienteId=abc',
      '?clienteId=0',
      '?clienteId=-1',
      '?clienteId=1.5',
      '?desde=10-03-2025',
      '?desde=2025-3-10',
      '?desde=2025-02-30',
      '?hasta=ayer',
      '?hasta=2025-03-10T00:00:00Z',
      '?desde=2025-03-11&hasta=2025-03-10',
    ])('rechaza %s con 400', async function (consulta) {
      await como(tokenEncargada, 'get', `${RUTA}${consulta}`).expect(400);
    });
  });

  describe('paginación', function () {
    it('por defecto usa la página 1 y 20 por página', async function () {
      await expect(consultar()).resolves.toMatchObject({ pagina: 1, porPagina: 20 });
    });

    it('acepta hasta 50 por página', async function () {
      await expect(consultar('?porPagina=50')).resolves.toMatchObject({ porPagina: 50 });
    });

    it('recorre del más reciente al más antiguo sin repetir ni saltar', async function () {
      const creados: number[] = [];
      for (let indice = 0; indice < 5; indice++) {
        const numero = await crearPedido(idClienteB);
        await actualizar(numero, { creadoEn: new Date(`2025-05-0${indice + 1}T15:00:00.000Z`) });
        creados.push(numero);
      }
      const mismaFecha = await crearPedido(idClienteB);
      await actualizar(mismaFecha, { creadoEn: new Date('2025-05-05T15:00:00.000Z') });
      const filtro = `?clienteId=${idClienteB}&desde=2025-05-01&hasta=2025-05-05`;

      const lista: number[] = [];
      for (let numero = 1; numero <= 3; numero++) {
        const pagina = await consultar(`${filtro}&pagina=${numero}&porPagina=2`);
        expect(pagina).toMatchObject({ total: 6, pagina: numero, porPagina: 2, totalPaginas: 3 });
        lista.push(
          ...pagina.pedidos.map(function (pedido) {
            return pedido.numero;
          }),
        );
      }

      expect(lista).toEqual([mismaFecha, ...creados.reverse()]);
    });

    it('una página después de la última viene vacía con el total real', async function () {
      await crearPedido(idClienteA);

      const pagina = await consultar('?pagina=9999&porPagina=50');

      expect(pagina.pedidos).toEqual([]);
      expect(pagina.total).toBeGreaterThan(0);
      expect(pagina.pagina).toBe(9999);
    });

    it.each(['?porPagina=51', '?porPagina=0', '?porPagina=abc', '?pagina=0', '?pagina=1.5'])(
      'rechaza %s con 400',
      async function (consulta) {
        await como(tokenEncargada, 'get', `${RUTA}${consulta}`).expect(400);
      },
    );
  });

  describe('permisos y alcance', function () {
    it('la encargada y el dueño ven los pedidos de todos los creadores', async function () {
      const deEncargada = await crearPedido(idClienteA, tokenEncargada);
      const deDistribuidor = await crearPedido(idClienteA, tokenDistribuidor);

      for (const token of [tokenEncargada, tokenDueno]) {
        const lista = await numeros(`?clienteId=${idClienteA}`, token);
        expect(lista).toEqual(expect.arrayContaining([deEncargada, deDistribuidor]));
      }
    });

    it('el distribuidor solo ve los pedidos que creó, también con filtros', async function () {
      const propio = await crearPedido(idClienteA, tokenDistribuidor);
      const ajeno = await crearPedido(idClienteA, tokenEncargada);

      const pagina = await consultar(`?clienteId=${idClienteA}&porPagina=50`, tokenDistribuidor);
      const lista = pagina.pedidos.map(function (pedido) {
        return pedido.numero;
      });

      expect(lista).toContain(propio);
      expect(lista).not.toContain(ajeno);
      const propios = await prisma.pedido.count({
        where: { clienteId: idClienteA, creadoPorId: idDistribuidor },
      });
      expect(pagina.total).toBe(propios);
      const filas = await prisma.pedido.findMany({
        where: { numero: { in: lista } },
        select: { creadoPorId: true },
      });
      for (const fila of filas) {
        expect(fila.creadoPorId).toBe(idDistribuidor);
      }
    });

    it('un usuario con pedidos.ver_propios y sin pedidos propios recibe una página vacía', async function () {
      await crearPedido(idClienteA);
      const distribuidor = await crearUsuarioPrueba('001', 'distribuidor');

      await expect(consultar('', distribuidor.token)).resolves.toMatchObject({
        pedidos: [],
        total: 0,
      });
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
    ])('el %s recibe 403', async function (_rol, token) {
      const respuesta = await como(token(), 'get', RUTA).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('conceder pedidos.ver_todos amplía el alcance con el mismo token', async function () {
      const distribuidor = await crearUsuarioPrueba('002', 'distribuidor');
      const ajeno = await crearPedido(idClienteA, tokenEncargada);
      await expect(numeros('', distribuidor.token)).resolves.not.toContain(ajeno);

      await ajustarPermiso(distribuidor.id, 'pedidos.ver_todos', 'concedido');

      await expect(numeros(`?clienteId=${idClienteA}`, distribuidor.token)).resolves.toContain(
        ajeno,
      );
    });

    it('conceder pedidos.ver_propios a un empacador le da acceso solo a lo suyo', async function () {
      const empacador = await crearUsuarioPrueba('003', 'empacador');
      await crearPedido(idClienteA);
      await como(empacador.token, 'get', RUTA).expect(403);

      await ajustarPermiso(empacador.id, 'pedidos.ver_propios', 'concedido');

      await expect(consultar('', empacador.token)).resolves.toMatchObject({
        pedidos: [],
        total: 0,
      });
    });

    it('quitar pedidos.ver_todos a una encargada sin ver_propios retira el acceso', async function () {
      const encargada = await crearUsuarioPrueba('004', 'encargada');
      await como(encargada.token, 'get', RUTA).expect(200);

      await ajustarPermiso(encargada.id, 'pedidos.ver_todos', 'quitado');

      await como(encargada.token, 'get', RUTA).expect(403);
    });

    it('quitar pedidos.ver_todos y conceder ver_propios limita a la encargada a lo que creó', async function () {
      const encargada = await crearUsuarioPrueba('005', 'encargada');
      const ajeno = await crearPedido(idClienteA, tokenEncargada);
      const propio = await crearPedido(idClienteA, encargada.token);
      await ajustarPermiso(encargada.id, 'pedidos.ver_todos', 'quitado');
      await ajustarPermiso(encargada.id, 'pedidos.ver_propios', 'concedido');

      await expect(numeros('', encargada.token)).resolves.toEqual([propio]);
      expect(ajeno).not.toBe(propio);
    });
  });
});
