import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  DetallePedidoEmpleado,
  PaginaPedidosPorEmpacar,
  PedidoPorEmpacar,
  PedidoEmpacado,
  PedidoCliente,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { buscarClaves } from './detector-claves';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';
import { PrismaService } from './../src/prisma/prisma.service';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-empaque-1';
const PREFIJO_TELEFONO = '3990004';
const RUTA = '/api/ventas/empaque/pedidos';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const PATRON_PRIVADO = /costo|precio|total|saldo|telefono|direccion/i;

interface VarianteRespaldo {
  id: number;
  stockActual: number;
  stockReservado: number;
}

interface LineaPrueba {
  varianteId: number;
  cantidad: number;
  precioEsperado: number;
}

describe('Pedidos por empacar (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let escoba: LineaPrueba;
  let toalla: LineaPrueba;
  let idProductoEscoba: number;
  let ubicacionEscoba: number | null;
  let respaldos: VarianteRespaldo[];
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post' | 'put', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  async function crearPedido(lineas: LineaPrueba[], nota?: string): Promise<PedidoCliente> {
    const respuesta = await como(tokenCliente, 'post', '/api/ventas/pedidos')
      .send({ lineas, claveIdempotencia: randomUUID(), nota })
      .expect(201);
    const pedido = respuesta.body as PedidoCliente;
    idsPedidos.add(pedido.id);
    return pedido;
  }

  async function facturar(numero: number) {
    const detalle = await como(tokenEncargada, 'get', `/api/ventas/pedidos/${numero}`).expect(200);
    await como(tokenEncargada, 'post', `/api/ventas/pedidos/${numero}/facturar`)
      .send({
        formaPago: 'contado',
        versionEsperada: (detalle.body as DetallePedidoEmpleado).version,
      })
      .expect(201);
  }

  async function crearFacturado(lineas: LineaPrueba[] = [escoba], nota?: string) {
    const pedido = await crearPedido(lineas, nota);
    await facturar(pedido.numero);
    return pedido;
  }

  async function crearListo(lineas: LineaPrueba[] = [escoba], nota?: string) {
    const pedido = await crearFacturado(lineas, nota);
    for (const linea of lineas) {
      await como(tokenEmpacador, 'put', `${RUTA}/${pedido.numero}/lineas/${linea.varianteId}`)
        .send({ empacada: true })
        .expect(200);
    }
    return pedido;
  }

  async function consultar(consulta = '', token = tokenEmpacador) {
    const respuesta = await como(token, 'get', `${RUTA}${consulta}`).expect(200);
    return respuesta.body as PaginaPedidosPorEmpacar;
  }

  async function lineaDe(codigo: string, cantidad: number): Promise<LineaPrueba> {
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo }, activo: true },
      orderBy: { id: 'asc' },
    });
    const precio = await prisma.precio.findFirstOrThrow({
      where: { producto: { codigo }, vigenteDesde: { lte: new Date() } },
      orderBy: { vigenteDesde: 'desc' },
    });
    return { varianteId: variante.id, cantidad, precioEsperado: Number(precio.precio) };
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Empaque e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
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
    escoba = await lineaDe('P-001', 1);
    toalla = await lineaDe('P-007', 2);
    const productoEscoba = await prisma.producto.findUniqueOrThrow({
      where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-001' } },
    });
    idProductoEscoba = productoEscoba.id;
    ubicacionEscoba = productoEscoba.ubicacionId;
    respaldos = await prisma.variante.findMany({
      where: { id: { in: [escoba.varianteId, toalla.varianteId] } },
      select: { id: true, stockActual: true, stockReservado: true },
    });
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    for (const respaldo of respaldos) {
      await prisma.variante.update({
        where: { id: respaldo.id },
        data: { stockActual: respaldo.stockActual, stockReservado: respaldo.stockReservado },
      });
    }
    await prisma.producto.update({
      where: { id: idProductoEscoba },
      data: { ubicacionId: ubicacionEscoba },
    });
  });

  afterAll(async function () {
    await limpiarUsuarios();
    await app.close();
  });

  describe('contenido', function () {
    it('devuelve cliente, número, fecha, nota y líneas con nombres, códigos, cantidades y ubicación', async function () {
      await prisma.cuarto.upsert({
        where: { empresaId_nombre: { empresaId: EMPRESA_INICIAL_ID, nombre: 'E2E Cuarto' } },
        update: {},
        create: { empresaId: EMPRESA_INICIAL_ID, nombre: 'E2E Cuarto' },
      });
      const ubicacion = await prisma.ubicacion.create({
        data: { empresaId: EMPRESA_INICIAL_ID, cuarto: 'E2E Cuarto', caja: `Caja ${randomUUID()}` },
      });
      await prisma.producto.update({
        where: { id: idProductoEscoba },
        data: { ubicacionId: ubicacion.id },
      });
      const pedido = await crearFacturado([escoba, toalla], 'Empacar con cuidado');

      const { pedidos } = await consultar('?porPagina=50');
      await prisma.producto.update({
        where: { id: idProductoEscoba },
        data: { ubicacionId: ubicacionEscoba },
      });
      await prisma.ubicacion.delete({ where: { id: ubicacion.id } });

      const encontrado = pedidos.find(function (actual) {
        return actual.numero === pedido.numero;
      });
      const toallaBd = await prisma.variante.findUniqueOrThrow({
        where: { id: toalla.varianteId },
        include: { producto: { include: { ubicacion: true } } },
      });
      const clienteBd = await prisma.cliente.findFirstOrThrow({
        where: { usuario: { telefono: '3000000004' } },
      });
      const creado = await prisma.pedido.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: pedido.numero } },
      });
      const ubicacionToalla = toallaBd.producto.ubicacion;
      expect(encontrado).toEqual({
        numero: pedido.numero,
        fecha: creado.creadoEn.toISOString(),
        cliente: { id: clienteBd.id, nombre: clienteBd.nombre },
        nota: 'Empacar con cuidado',
        lineas: [
          {
            varianteId: escoba.varianteId,
            codigo: 'P-001',
            nombre: expect.any(String) as string,
            variante: null,
            codigoVariante: null,
            cantidad: 1,
            ubicacion: { id: ubicacion.id, cuarto: ubicacion.cuarto, caja: ubicacion.caja },
            empacada: false,
          },
          {
            varianteId: toalla.varianteId,
            codigo: 'P-007',
            nombre: toallaBd.producto.nombre,
            variante: toallaBd.nombre,
            codigoVariante: toallaBd.codigo,
            cantidad: 2,
            ubicacion: ubicacionToalla
              ? {
                  id: ubicacionToalla.id,
                  cuarto: ubicacionToalla.cuarto,
                  caja: ubicacionToalla.caja,
                }
              : null,
            empacada: false,
          },
        ],
      });
    });

    it('un producto sin ubicación llega con ubicación null', async function () {
      await prisma.producto.update({
        where: { id: idProductoEscoba },
        data: { ubicacionId: null },
      });
      const pedido = await crearFacturado();

      const { pedidos } = await consultar('?porPagina=50');

      const encontrado = pedidos.find(function (actual) {
        return actual.numero === pedido.numero;
      });
      expect(encontrado?.lineas[0].ubicacion).toBeNull();
    });

    it('solo incluye pedidos facturados', async function () {
      const pendiente = await crearPedido([escoba]);
      const cancelado = await crearPedido([escoba]);
      await prisma.pedido.update({
        where: { id: cancelado.id },
        data: { estado: 'cancelado' },
      });
      const empacado = await crearFacturado();
      await prisma.pedido.update({ where: { id: empacado.id }, data: { estado: 'empacado' } });
      const facturado = await crearFacturado();

      const { pedidos } = await consultar('?porPagina=50');

      const numeros = pedidos.map(function (pedido) {
        return pedido.numero;
      });
      expect(numeros).toContain(facturado.numero);
      expect(numeros).not.toContain(pendiente.numero);
      expect(numeros).not.toContain(cancelado.numero);
      expect(numeros).not.toContain(empacado.numero);
    });

    it('no expone costos, precios ni datos de contacto, y no cambia el pedido', async function () {
      const pedido = await crearFacturado([escoba, toalla]);
      const antes = await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });

      const pagina = await consultar('?porPagina=50');

      expect(buscarClaves(pagina.pedidos, PATRON_PRIVADO)).toEqual([]);
      expect(await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } })).toEqual(antes);
    });
  });

  describe('paginación', function () {
    it('por defecto usa la página 1 y 20 por página', async function () {
      await expect(consultar()).resolves.toMatchObject({ pagina: 1, porPagina: 20 });
    });

    it('recorre las páginas de la más antigua a la más reciente sin repetir ni saltar', async function () {
      const creados = [await crearFacturado(), await crearFacturado(), await crearFacturado()];
      const total = await prisma.pedido.count({ where: { estado: 'facturado' } });
      const totalPaginas = Math.ceil(total / 2);

      const numeros: number[] = [];
      for (let numero = 1; numero <= totalPaginas; numero++) {
        const pagina = await consultar(`?pagina=${numero}&porPagina=2`);
        expect(pagina).toMatchObject({ total, pagina: numero, porPagina: 2, totalPaginas });
        expect(pagina.pedidos.length).toBeLessThanOrEqual(2);
        numeros.push(
          ...pagina.pedidos.map(function (pedido) {
            return pedido.numero;
          }),
        );
      }

      expect(numeros).toHaveLength(total);
      expect(new Set(numeros).size).toBe(total);
      expect(numeros.slice(-3)).toEqual(
        creados.map(function (pedido) {
          return pedido.numero;
        }),
      );
    });

    it('una página después de la última viene vacía', async function () {
      await crearFacturado();

      const pagina = await consultar('?pagina=9999&porPagina=50');

      expect(pagina.pedidos).toEqual([]);
      expect(pagina.total).toBeGreaterThan(0);
    });

    it.each(['?porPagina=51', '?porPagina=0', '?porPagina=abc', '?pagina=0', '?pagina=1.5'])(
      'rechaza %s con 400',
      async function (consulta) {
        await como(tokenEmpacador, 'get', `${RUTA}${consulta}`).expect(400);
      },
    );
  });

  describe('un pedido', function () {
    it('devuelve el pedido facturado igual que en la cola, con su avance por línea', async function () {
      const pedido = await crearFacturado([escoba, toalla], 'Frágil');
      await como(tokenEmpacador, 'put', `${RUTA}/${pedido.numero}/lineas/${toalla.varianteId}`)
        .send({ empacada: true })
        .expect(200);

      const respuesta = await como(tokenEmpacador, 'get', `${RUTA}/${pedido.numero}`).expect(200);

      const enCola = (await consultar('?porPagina=50')).pedidos.find(function (fila) {
        return fila.numero === pedido.numero;
      });
      expect(respuesta.body).toEqual(enCola);
      const lineas = (respuesta.body as PedidoPorEmpacar).lineas;
      expect(
        lineas.map(function (linea) {
          return [linea.varianteId, linea.empacada];
        }),
      ).toEqual([
        [escoba.varianteId, false],
        [toalla.varianteId, true],
      ]);
      expect(buscarClaves(respuesta.body, PATRON_PRIVADO)).toEqual([]);
    });

    it('responde 404 si el pedido no está listo para empacar o no existe, y 400 si el número no es válido', async function () {
      const pendiente = await crearPedido([escoba]);
      const empacado = await crearListo();
      await como(tokenEmpacador, 'post', `${RUTA}/${empacado.numero}/empacar`).expect(200);

      await como(tokenEmpacador, 'get', `${RUTA}/${pendiente.numero}`).expect(404);
      await como(tokenEmpacador, 'get', `${RUTA}/${empacado.numero}`).expect(404);
      await como(tokenEmpacador, 'get', `${RUTA}/999999999`).expect(404);
      await como(tokenEmpacador, 'get', `${RUTA}/abc`).expect(400);
    });

    it('exige empaque.gestionar', async function () {
      const pedido = await crearFacturado();

      await como(tokenEncargada, 'get', `${RUTA}/${pedido.numero}`).expect(403);
      await como(tokenCliente, 'get', `${RUTA}/${pedido.numero}`).expect(403);
      await request(app.getHttpServer()).get(`${RUTA}/${pedido.numero}`).expect(401);
    });
  });

  describe('permisos', function () {
    it('el empacador y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await consultar('', tokenEmpacador);
      await consultar('', desarrollador.token);
    });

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
    ])('el %s recibe 403', async function (_rol, token) {
      const respuesta = await como(token(), 'get', RUTA).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('un permiso concedido da acceso y uno quitado lo retira con el mismo token', async function () {
      const distribuidor = await crearUsuarioPrueba('002', 'distribuidor');
      const empacador = await crearUsuarioPrueba('003', 'empacador');
      await como(distribuidor.token, 'get', RUTA).expect(403);
      await como(empacador.token, 'get', RUTA).expect(200);

      await ajustarPermisosDePrueba({
        data: [
          {
            usuarioId: distribuidor.id,
            permiso: 'empaque.gestionar',
            tipo: 'concedido',
            asignadoPorId: idEncargada,
          },
          {
            usuarioId: empacador.id,
            permiso: 'empaque.gestionar',
            tipo: 'quitado',
            asignadoPorId: idEncargada,
          },
        ],
      });

      await como(distribuidor.token, 'get', RUTA).expect(200);
      await como(empacador.token, 'get', RUTA).expect(403);
    });
  });

  describe('empacar', function () {
    function rutaEmpacar(numero: number | string) {
      return `${RUTA}/${numero}/empacar`;
    }

    function empacar(numero: number | string, token = tokenEmpacador) {
      return como(token, 'post', rutaEmpacar(numero));
    }

    function enviar(peticion: request.Test): Promise<request.Response> {
      return peticion.then(function (respuesta) {
        return respuesta;
      });
    }

    async function esperarBloqueo() {
      for (let intento = 0; intento < 100; intento++) {
        const filas = await app.get(PrismaService).$queryRaw<{ esperando: bigint }[]>`
          SELECT count(*) AS esperando
          FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        if (Number(filas[0].esperando) > 0) {
          return;
        }
        await new Promise(function (resolver) {
          setTimeout(resolver, 50);
        });
      }
      throw new Error('La petición nunca quedó esperando el bloqueo');
    }

    function fila(id: number) {
      return prisma.pedido.findUniqueOrThrow({ where: { id } });
    }

    it('pasa de facturado a empacado con empacador y fecha, y sale de la lista', async function () {
      const idEmpacador = (
        await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000002') })
      ).id;
      const pedido = await crearListo();
      const antes = Date.now();

      const respuesta = await empacar(pedido.numero).expect(200);

      const actual = await fila(pedido.id);
      expect(actual).toMatchObject({ estado: 'empacado', empacadorId: idEmpacador });
      expect(actual.fechaEmpaque?.getTime()).toBeGreaterThanOrEqual(antes - 1000);
      expect(respuesta.body).toEqual({
        numero: pedido.numero,
        estado: 'empacado',
        fechaEmpaque: actual.fechaEmpaque?.toISOString(),
        empacador: { id: idEmpacador, nombre: expect.any(String) as string },
      });
      const { pedidos } = await consultar('?porPagina=50');
      expect(
        pedidos.some(function (actualEnLista) {
          return actualEnLista.numero === pedido.numero;
        }),
      ).toBe(false);
    });

    it('no cambia el stock ni la reserva', async function () {
      const pedido = await crearListo();
      const antes = await prisma.variante.findUniqueOrThrow({
        where: { id: escoba.varianteId },
      });

      await empacar(pedido.numero).expect(200);

      const despues = await prisma.variante.findUniqueOrThrow({
        where: { id: escoba.varianteId },
      });
      expect(despues.stockActual).toBe(antes.stockActual);
      expect(despues.stockReservado).toBe(antes.stockReservado);
    });

    it('un reintento de otro empacador responde el estado actual sin reemplazar quién ni cuándo', async function () {
      const otro = await crearUsuarioPrueba('010', 'empacador');
      const pedido = await crearListo();
      const primera = await empacar(pedido.numero).expect(200);
      const tras = await fila(pedido.id);

      const reintento = await empacar(pedido.numero, otro.token).expect(200);

      expect(reintento.body).toEqual(primera.body);
      const actual = await fila(pedido.id);
      expect(actual.empacadorId).toBe(tras.empacadorId);
      expect(actual.fechaEmpaque).toEqual(tras.fechaEmpaque);
      expect(actual.actualizadoEn).toEqual(tras.actualizadoEn);
    });

    it.each(['pendiente', 'en_reparto', 'entregado', 'cancelado'] as const)(
      'rechaza un pedido %s con 409 sin modificarlo',
      async function (estado) {
        const pedido = await crearPedido([escoba]);
        await prisma.pedido.update({ where: { id: pedido.id }, data: { estado } });
        const antes = await fila(pedido.id);

        const respuesta = await empacar(pedido.numero).expect(409);

        expect((respuesta.body as { message: string }).message).toBe(
          'Solo se pueden empacar pedidos facturados',
        );
        expect(await fila(pedido.id)).toEqual(antes);
      },
    );

    it('un pedido inexistente responde 404 y un número inválido 400', async function () {
      const respuesta = await empacar(99999999).expect(404);

      expect((respuesta.body as { message: string }).message).toBe('El pedido no existe');
      await empacar('abc').expect(400);
    });

    it('empaques simultáneos de varios empacadores dejan un solo autor y la misma respuesta', async function () {
      const segundo = await crearUsuarioPrueba('011', 'empacador');
      const tercero = await crearUsuarioPrueba('012', 'empacador');
      for (let ronda = 0; ronda < 3; ronda++) {
        const pedido = await crearListo();

        const respuestas = await Promise.all([
          empacar(pedido.numero),
          empacar(pedido.numero, segundo.token),
          empacar(pedido.numero, tercero.token),
        ]);

        const actual = await fila(pedido.id);
        for (const respuesta of respuestas) {
          expect(respuesta.status).toBe(200);
          const cuerpo = respuesta.body as PedidoEmpacado;
          expect(cuerpo.empacador?.id).toBe(actual.empacadorId);
          expect(cuerpo.fechaEmpaque).toBe(actual.fechaEmpaque?.toISOString());
        }
      }
    });

    it('espera el bloqueo y usa el estado confirmado: un pedido cancelado mientras esperaba se rechaza', async function () {
      const pedido = await crearListo();
      let enCurso: Promise<request.Response> | null = null;

      await prisma.$transaction(
        async function (tx) {
          await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${pedido.id} FOR UPDATE`;
          await tx.pedido.update({ where: { id: pedido.id }, data: { estado: 'cancelado' } });
          enCurso = enviar(empacar(pedido.numero));
          await esperarBloqueo();
        },
        { timeout: 15000 },
      );
      const respuesta = await (enCurso as unknown as Promise<request.Response>);

      expect(respuesta.status).toBe(409);
      expect(await fila(pedido.id)).toMatchObject({
        estado: 'cancelado',
        empacadorId: null,
        fechaEmpaque: null,
      });
    });

    it('si otro lo empacó mientras esperaba, conserva a ese empacador', async function () {
      const otro = await crearUsuarioPrueba('013', 'empacador');
      const pedido = await crearListo();
      const fecha = new Date('2026-11-01T12:00:00.000Z');
      let enCurso: Promise<request.Response> | null = null;

      await prisma.$transaction(
        async function (tx) {
          await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${pedido.id} FOR UPDATE`;
          await tx.pedido.update({
            where: { id: pedido.id },
            data: { estado: 'empacado', empacadorId: otro.id, fechaEmpaque: fecha },
          });
          enCurso = enviar(empacar(pedido.numero));
          await esperarBloqueo();
        },
        { timeout: 15000 },
      );
      const respuesta = await (enCurso as unknown as Promise<request.Response>);

      expect(respuesta.status).toBe(200);
      expect((respuesta.body as PedidoEmpacado).empacador?.id).toBe(otro.id);
      expect(await fila(pedido.id)).toMatchObject({ empacadorId: otro.id, fechaEmpaque: fecha });
    });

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
    ])('el %s recibe 403 y el pedido no cambia', async function (_rol, token) {
      const pedido = await crearListo();

      const respuesta = await empacar(pedido.numero, token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(await fila(pedido.id)).toMatchObject({ estado: 'facturado', empacadorId: null });
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).post(rutaEmpacar(1)).expect(401);
    });

    it('un permiso concedido permite empacar y uno quitado lo impide, con el mismo token', async function () {
      const distribuidor = await crearUsuarioPrueba('014', 'distribuidor');
      const empacador = await crearUsuarioPrueba('015', 'empacador');
      await ajustarPermisosDePrueba({
        data: [
          {
            usuarioId: distribuidor.id,
            permiso: 'empaque.gestionar',
            tipo: 'concedido',
            asignadoPorId: idEncargada,
          },
          {
            usuarioId: empacador.id,
            permiso: 'empaque.gestionar',
            tipo: 'quitado',
            asignadoPorId: idEncargada,
          },
        ],
      });
      const pedido = await crearListo();

      await empacar(pedido.numero, empacador.token).expect(403);
      await empacar(pedido.numero, distribuidor.token).expect(200);

      expect((await fila(pedido.id)).empacadorId).toBe(distribuidor.id);
    });
  });
});
