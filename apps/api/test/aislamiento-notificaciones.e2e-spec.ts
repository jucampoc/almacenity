import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { request as solicitudHttp, type ClientRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MENSAJE_SUSCRIPCION_AJENA } from './../src/comun/push/mensajes-push';
import { ProveedorPush, type DestinoPush } from './../src/comun/push/proveedor-push';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-notificaciones.e2e-spec.ts';
const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const TELEFONO_DUENO_A = process.env.SEMILLA_DUENO_TELEFONO as string;
const PREFIJO_ENDPOINT = 'https://fcm.googleapis.com/fcm/send/aislamiento-';
const P256DH = 'B'.repeat(87);
const AUTH = 'a'.repeat(22);
const PREFIJO_A = 'NOTEMP-';
const PRECIO_A = 15000;
const LIMITE_PEDIDOS = '2';
const ESPERA_SIN_EVENTOS_MS = 400;
const ID_INEXISTENTE = 2147483647;

type Quien = 'duenoA' | 'encargadaA' | 'clienteA' | 'duenoB' | 'encargadaB' | 'clienteB';

interface Conexion {
  estado: number;
  eventos: string[];
  solicitud: ClientRequest;
}

function esperar(ms: number): Promise<void> {
  return new Promise(function (resolver) {
    setTimeout(resolver, ms);
  });
}

async function esperarHasta(condicion: () => boolean, maximoMs = 3000): Promise<void> {
  const limite = Date.now() + maximoMs;
  while (!condicion()) {
    if (Date.now() > limite) {
      throw new Error('La condición no se cumplió a tiempo');
    }
    await esperar(20);
  }
}

function endpoint(nombre: string): string {
  return `${PREFIJO_ENDPOINT}${nombre}`;
}

describe('Aislamiento de push, tiempo real y límites entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let puerto: number;
  const tokens = {} as Record<Quien, string>;
  let clienteA: number;
  let varianteA: number;
  const proveedor = {
    clavePublica: jest.fn<string | null, []>(),
    enviar: jest.fn<Promise<void>, [DestinoPush, string]>(),
  };
  const abiertas: Conexion[] = [];
  const anteriorLimite = process.env.LIMITE_PEDIDOS_POR_HORA;

  function como(quien: Quien, metodo: 'get' | 'put' | 'post' | 'delete', ruta: string) {
    return request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${tokens[quien]}`)
      .set('Host', hostDeToken(tokens[quien]));
  }

  function suscribir(quien: Quien, nombre: string) {
    return como(quien, 'put', '/api/push/suscripcion').send({
      endpoint: endpoint(nombre),
      p256dh: P256DH,
      auth: AUTH,
    });
  }

  function suscripcion(nombre: string) {
    return prisma.suscripcionPush.findUnique({
      where: { endpoint: endpoint(nombre) },
      select: { empresaId: true, usuarioId: true },
    });
  }

  function pedirPorEmpleado(quien: 'encargadaA' | 'encargadaB') {
    const deA = quien === 'encargadaA';
    return como(quien, 'post', '/api/ventas/pedidos/por-cliente').send({
      clienteId: deA ? clienteA : semilla.clienteId,
      lineas: [
        {
          varianteId: deA ? varianteA : semilla.varianteId,
          cantidad: 1,
          precioEsperado: deA ? PRECIO_A : 10000,
        },
      ],
      claveIdempotencia: randomUUID(),
    });
  }

  function endpointsEnviados(): string[] {
    return proveedor.enviar.mock.calls.map(function ([destino]) {
      return destino.endpoint;
    });
  }

  function conectar(quien: Quien, encabezados: Record<string, string> = {}): Promise<Conexion> {
    return new Promise(function (resolver, rechazar) {
      const solicitud = solicitudHttp(
        {
          host: '127.0.0.1',
          port: puerto,
          path: '/api/tiempo-real/eventos?empresaId=1',
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${tokens[quien]}`,
            Host: hostDeToken(tokens[quien]),
            ...encabezados,
          },
        },
        function (respuesta) {
          const conexion: Conexion = { estado: respuesta.statusCode ?? 0, eventos: [], solicitud };
          abiertas.push(conexion);
          let pendiente = '';
          respuesta.setEncoding('utf8');
          respuesta.on('data', function (trozo: string) {
            pendiente += trozo;
            const bloques = pendiente.split('\n\n');
            pendiente = bloques.pop() ?? '';
            for (const bloque of bloques) {
              const linea = bloque.split('\n').find(function (texto) {
                return texto.startsWith('event: ');
              });
              if (linea) {
                conexion.eventos.push(linea.slice('event: '.length));
              }
            }
          });
          resolver(conexion);
        },
      );
      solicitud.on('error', function (error) {
        if (
          !abiertas.some(function (conexion) {
            return conexion.solicitud === solicitud;
          })
        ) {
          rechazar(error);
        }
      });
      solicitud.end();
    });
  }

  async function conectarListo(
    quien: Quien,
    encabezados: Record<string, string> = {},
  ): Promise<Conexion> {
    const conexion = await conectar(quien, encabezados);
    expect(conexion.estado).toBe(200);
    await esperarHasta(function () {
      return conexion.eventos.includes('conectado');
    });
    return conexion;
  }

  function pedidosRecibidos(conexion: Conexion): number {
    return conexion.eventos.filter(function (evento) {
      return evento === 'pedidos';
    }).length;
  }

  async function entrar(telefono: string, contrasena: string, host?: string): Promise<string> {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/iniciar-sesion');
    const respuesta = await (host ? peticion.set('Host', host) : peticion)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function limpiarA(): Promise<void> {
    await prisma.suscripcionPush.deleteMany({
      where: { endpoint: { startsWith: PREFIJO_ENDPOINT } },
    });
    const producto = { codigo: { startsWith: PREFIJO_A } };
    const pedidos = await prisma.pedido.findMany({
      where: { detalles: { some: { variante: { producto } } } },
      select: { id: true },
    });
    const ids = pedidos.map(function (pedido) {
      return pedido.id;
    });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    await prisma.precio.deleteMany({ where: { producto } });
    await prisma.variante.deleteMany({ where: { producto } });
    await prisma.producto.deleteMany({ where: producto });
  }

  beforeAll(async function () {
    process.env.LIMITE_PEDIDOS_POR_HORA = LIMITE_PEDIDOS;
    proveedor.clavePublica.mockReturnValue('clave-publica-de-prueba');
    proveedor.enviar.mockResolvedValue(undefined);
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ProveedorPush)
      .useValue(proveedor)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.listen(0, '127.0.0.1');
    puerto = (app.getHttpServer().address() as AddressInfo).port;
    prisma = clientePropietario();
    await limpiarA();
    semilla = await sembrarEmpresaB(prisma);
    await prisma.variante.update({ where: { id: semilla.varianteId }, data: { stockActual: 100 } });

    const encargadaA = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000001'),
    });
    const usuarioClienteA = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000004'),
    });
    clienteA = (await prisma.cliente.findFirstOrThrow({ where: { usuarioId: usuarioClienteA.id } }))
      .id;
    const categoria = await prisma.categoria.findFirstOrThrow({
      where: { empresaId: EMPRESA_INICIAL_ID },
      orderBy: { id: 'asc' },
    });
    const producto = await prisma.producto.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        codigo: `${PREFIJO_A}1`,
        nombre: 'Producto de notificaciones por empresa',
        categoriaId: categoria.id,
        variantes: { create: { nombre: 'Única', stockActual: 100, costoPromedio: 5000 } },
        precios: {
          create: {
            precio: PRECIO_A,
            vigenteDesde: new Date(Date.now() - 86400000),
            usuarioId: encargadaA.id,
          },
        },
      },
      include: { variantes: true },
    });
    varianteA = producto.variantes[0].id;

    tokens.duenoA = await entrar(TELEFONO_DUENO_A, CONTRASENA_A);
    tokens.encargadaA = await entrar('3000000001', CONTRASENA_A);
    tokens.clienteA = await entrar('3000000004', CONTRASENA_A);
    tokens.duenoB = await entrar(
      semilla.usuarios.dueno.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );
    tokens.encargadaB = await entrar(
      semilla.usuarios.encargada.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );
    tokens.clienteB = await entrar(
      semilla.usuarios.cliente.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );
  });

  beforeEach(function () {
    proveedor.enviar.mockClear();
  });

  afterAll(async function () {
    for (const conexion of abiertas) {
      conexion.solicitud.destroy();
    }
    await limpiarA();
    await limpiarEmpresaB(prisma);
    await app.close();
    if (anteriorLimite === undefined) {
      delete process.env.LIMITE_PEDIDOS_POR_HORA;
    } else {
      process.env.LIMITE_PEDIDOS_POR_HORA = anteriorLimite;
    }
  });

  it('el inventario de rutas asigna a este archivo las rutas de push y tiempo real', function () {
    const asignadas = Object.entries(INVENTARIO_RUTAS)
      .filter(function ([, estado]) {
        return 'caso' in estado && estado.caso === ARCHIVO_CASOS;
      })
      .map(function ([ruta]) {
        return ruta;
      })
      .sort();

    expect(asignadas).toEqual([
      'DELETE /api/push/suscripcion',
      'GET /api/tiempo-real/eventos',
      'PUT /api/push/suscripcion',
    ]);
  });

  describe('PUT y DELETE /api/push/suscripcion', function () {
    it('la suscripción se guarda en la empresa del usuario, aunque el cliente declare otra', async function () {
      await suscribir('duenoB', 'b')
        .set('X-Empresa-Id', String(EMPRESA_INICIAL_ID))
        .query({ empresaId: EMPRESA_INICIAL_ID })
        .expect(204);
      await suscribir('duenoA', 'a').set('X-Empresa-Id', String(semilla.empresaId)).expect(204);
      await como('duenoA', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('declarada'), p256dh: P256DH, auth: AUTH, empresaId: 2 })
        .expect(400);

      expect(await suscripcion('b')).toEqual({
        empresaId: semilla.empresaId,
        usuarioId: semilla.usuarios.dueno.id,
      });
      expect(await suscripcion('a')).toMatchObject({ empresaId: EMPRESA_INICIAL_ID });
      expect(await suscripcion('declarada')).toBeNull();
    });

    it('A no puede tomar ni borrar la suscripción de B con su endpoint', async function () {
      const tomada = await suscribir('encargadaA', 'b');
      await como('encargadaA', 'delete', '/api/push/suscripcion')
        .send({ endpoint: endpoint('b') })
        .expect(204);
      await como('duenoA', 'delete', '/api/push/suscripcion')
        .send({ endpoint: endpoint('b') })
        .expect(204);

      expect(tomada.status).toBe(409);
      expect(tomada.body).toEqual({
        statusCode: 409,
        message: MENSAJE_SUSCRIPCION_AJENA,
        error: 'Conflict',
      });
      expect(await suscripcion('b')).toEqual({
        empresaId: semilla.empresaId,
        usuarioId: semilla.usuarios.dueno.id,
      });
    });

    it('B tampoco puede tomar ni borrar la suscripción de A', async function () {
      const tomada = await suscribir('encargadaB', 'a');
      await como('duenoB', 'delete', '/api/push/suscripcion')
        .send({ endpoint: endpoint('a') })
        .expect(204);

      expect(tomada.status).toBe(409);
      expect(await suscripcion('a')).toMatchObject({ empresaId: EMPRESA_INICIAL_ID });
    });

    it('las notificaciones de un pedido solo llegan a dispositivos de su empresa', async function () {
      await pedirPorEmpleado('encargadaB').expect(201);
      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length >= 1;
      });
      await esperar(ESPERA_SIN_EVENTOS_MS);
      expect(endpointsEnviados()).toEqual([endpoint('b')]);

      proveedor.enviar.mockClear();
      await pedirPorEmpleado('encargadaA').expect(201);
      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length >= 1;
      });
      await esperar(ESPERA_SIN_EVENTOS_MS);
      expect(endpointsEnviados()).toEqual([endpoint('a')]);
    });
  });

  describe('GET /api/tiempo-real/eventos', function () {
    it('con conexiones simultáneas, cada empresa solo recibe sus cambios de pedidos', async function () {
      const conexionA = await conectarListo('duenoA');
      const conexionB = await conectarListo('duenoB');
      const declarandoB = await conectarListo('duenoA', {
        'X-Empresa-Id': String(semilla.empresaId),
      });

      await pedirPorEmpleado('encargadaB').expect(201);
      await esperarHasta(function () {
        return pedidosRecibidos(conexionB) === 1;
      });
      await esperar(ESPERA_SIN_EVENTOS_MS);
      expect(pedidosRecibidos(conexionA)).toBe(0);
      expect(pedidosRecibidos(declarandoB)).toBe(0);

      await pedirPorEmpleado('encargadaA').expect(201);
      await esperarHasta(function () {
        return pedidosRecibidos(conexionA) === 1 && pedidosRecibidos(declarandoB) === 1;
      });
      await esperar(ESPERA_SIN_EVENTOS_MS);
      expect(pedidosRecibidos(conexionB)).toBe(1);
    });
  });

  describe('límites de pedidos por usuario', function () {
    it('el límite de B no se comparte con A, y declarar otra empresa no lo evita', async function () {
      const pedirComoClienteB = function () {
        return como('clienteB', 'post', '/api/ventas/pedidos')
          .set('X-Empresa-Id', String(EMPRESA_INICIAL_ID))
          .send({
            lineas: [{ varianteId: semilla.varianteId, cantidad: 1, precioEsperado: 10000 }],
            claveIdempotencia: randomUUID(),
          });
      };
      for (let vez = 0; vez < Number(LIMITE_PEDIDOS); vez += 1) {
        await pedirComoClienteB().expect(201);
      }

      const bloqueada = await pedirComoClienteB();
      const deA = await como('clienteA', 'post', '/api/ventas/pedidos').send({
        lineas: [{ varianteId: ID_INEXISTENTE, cantidad: 1, precioEsperado: 1 }],
        claveIdempotencia: randomUUID(),
      });

      expect(bloqueada.status).toBe(429);
      expect(deA.status).not.toBe(429);
    });
  });
});
