import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { request as solicitudHttp, type ClientRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { Subject } from 'rxjs';
import type { RespuestaInicioSesion, ResumenPedidosPendientes } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { ProveedorPush } from './../src/comun/push/proveedor-push';
import { EventosPedidos } from './../src/comun/tiempo-real/eventos-pedidos';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA_EVENTOS = '/api/tiempo-real/eventos';
const ESPERA_SIN_EVENTOS_MS = 300;

interface Conexion {
  estado: number;
  tipoContenido: string;
  eventos: string[];
  solicitud: ClientRequest;
  cerrada: boolean;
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

function contar(conexion: Conexion, tipo: string): number {
  return conexion.eventos.filter(function (evento) {
    return evento === tipo;
  }).length;
}

describe('Canal en tiempo real de pedidos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let puerto: number;
  const tokens: Record<string, string> = {};
  let idCliente: number;
  let linea: { varianteId: number; precio: number };
  let respaldo: { stockActual: number; stockReservado: number };
  const idsPedidos = new Set<number>();
  const abiertas: Conexion[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(quien: string, metodo: 'get' | 'post', ruta: string) {
    return request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${tokens[quien]}`);
  }

  function conectar(quien: string | null): Promise<Conexion> {
    return new Promise(function (resolver, rechazar) {
      const encabezados: Record<string, string> = { Accept: 'text/event-stream' };
      if (quien) {
        encabezados.Authorization = `Bearer ${tokens[quien]}`;
      }
      const solicitud = solicitudHttp(
        { host: '127.0.0.1', port: puerto, path: RUTA_EVENTOS, headers: encabezados },
        function (respuesta) {
          const conexion: Conexion = {
            estado: respuesta.statusCode ?? 0,
            tipoContenido: String(respuesta.headers['content-type'] ?? ''),
            eventos: [],
            solicitud,
            cerrada: false,
          };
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
          respuesta.on('close', function () {
            conexion.cerrada = true;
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

  async function conectarListo(quien: string): Promise<Conexion> {
    const conexion = await conectar(quien);
    expect(conexion.estado).toBe(200);
    await esperarHasta(function () {
      return contar(conexion, 'conectado') === 1;
    });
    return conexion;
  }

  async function pendientes(quien: string): Promise<number> {
    const respuesta = await como(quien, 'get', '/api/ventas/pedidos/resumen').expect(200);
    return (respuesta.body as ResumenPedidosPendientes).pendientes;
  }

  function lineas() {
    return [{ varianteId: linea.varianteId, cantidad: 1, precioEsperado: linea.precio }];
  }

  async function crearDelCliente(): Promise<number> {
    const respuesta = await como('cliente', 'post', '/api/ventas/pedidos')
      .send({ lineas: lineas(), claveIdempotencia: randomUUID() })
      .expect(201);
    const { id, numero } = respuesta.body as { id: number; numero: number };
    idsPedidos.add(id);
    return numero;
  }

  async function crearPorDistribuidor(): Promise<number> {
    const respuesta = await como('distribuidor', 'post', '/api/ventas/pedidos/por-cliente')
      .send({ clienteId: idCliente, lineas: lineas(), claveIdempotencia: randomUUID() })
      .expect(201);
    const { id, numero } = respuesta.body as { id: number; numero: number };
    idsPedidos.add(id);
    return numero;
  }

  async function version(numero: number): Promise<string> {
    const respuesta = await como('encargada', 'get', `/api/ventas/pedidos/${numero}`).expect(200);
    return (respuesta.body as { version: string }).version;
  }

  function oyentes(): number {
    const eventos: unknown = app.get(EventosPedidos);
    return (eventos as { sujeto: Subject<unknown> }).sujeto.observers.length;
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ProveedorPush)
      .useValue({
        clavePublica: function () {
          return null;
        },
        enviar: jest.fn(),
      })
      .compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.listen(0, '127.0.0.1');
    puerto = (app.getHttpServer().address() as AddressInfo).port;
    prisma = clientePropietario();
    const telefonos: Record<string, string> = {
      dueno: process.env.SEMILLA_DUENO_TELEFONO as string,
      encargada: '3000000001',
      empacador: '3000000002',
      distribuidor: '3000000003',
      cliente: '3000000004',
    };
    for (const [quien, telefono] of Object.entries(telefonos)) {
      tokens[quien] = await entrar(telefono);
    }
    const usuarioCliente = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial(telefonos.cliente),
    });
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { usuarioId: usuarioCliente.id } }))
      .id;
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    const vigente = await prisma.precio.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' }, vigenteDesde: { lte: new Date() } },
      orderBy: { vigenteDesde: 'desc' },
    });
    linea = { varianteId: variante.id, precio: Number(vigente.precio) };
    respaldo = { stockActual: variante.stockActual, stockReservado: variante.stockReservado };
  });

  afterEach(async function () {
    for (const conexion of abiertas.splice(0)) {
      conexion.solicitud.destroy();
    }
    const ids = [...idsPedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    await prisma.variante.update({ where: { id: linea.varianteId }, data: respaldo });
  });

  afterAll(async function () {
    await app.close();
  });

  describe('acceso', function () {
    it('sin sesión responde 401', async function () {
      const conexion = await conectar(null);

      expect(conexion.estado).toBe(401);
    });

    it.each(['cliente', 'empacador'])(
      'el %s, que no ve pedidos, recibe 403',
      async function (quien) {
        const conexion = await conectar(quien);

        expect(conexion.estado).toBe(403);
      },
    );

    it('abre un flujo SSE y avisa al conectar', async function () {
      const conexion = await conectarListo('encargada');

      expect(conexion.tipoContenido).toContain('text/event-stream');
      expect(conexion.eventos).toEqual(['conectado']);
    });
  });

  describe('contador de pendientes', function () {
    it('el resumen respeta el alcance: todos para la encargada, solo los propios para el distribuidor', async function () {
      const antesEncargada = await pendientes('encargada');
      const antesDistribuidor = await pendientes('distribuidor');

      await crearDelCliente();
      await crearPorDistribuidor();

      expect(await pendientes('encargada')).toBe(antesEncargada + 2);
      expect(await pendientes('distribuidor')).toBe(antesDistribuidor + 1);
      await como('cliente', 'get', '/api/ventas/pedidos/resumen').expect(403);
      await como('empacador', 'get', '/api/ventas/pedidos/resumen').expect(403);
    });

    it('al crear un pedido avisa al instante y el contador sube', async function () {
      const encargada = await conectarListo('encargada');
      const dueno = await conectarListo('dueno');
      const antes = await pendientes('encargada');

      await crearDelCliente();

      await esperarHasta(function () {
        return contar(encargada, 'pedidos') === 1 && contar(dueno, 'pedidos') === 1;
      });
      expect(await pendientes('encargada')).toBe(antes + 1);
    });

    it('el distribuidor no recibe avisos de pedidos ajenos, pero sí de los suyos', async function () {
      const distribuidor = await conectarListo('distribuidor');
      const encargada = await conectarListo('encargada');

      await crearDelCliente();
      await esperarHasta(function () {
        return contar(encargada, 'pedidos') === 1;
      });
      await esperar(ESPERA_SIN_EVENTOS_MS);
      expect(contar(distribuidor, 'pedidos')).toBe(0);

      await crearPorDistribuidor();
      await esperarHasta(function () {
        return contar(distribuidor, 'pedidos') === 1;
      });
    });

    it('al facturar un pedido pendiente avisa y el contador baja', async function () {
      const numero = await crearPorDistribuidor();
      const distribuidor = await conectarListo('distribuidor');
      const encargada = await conectarListo('encargada');
      const antesEncargada = await pendientes('encargada');
      const antesDistribuidor = await pendientes('distribuidor');

      await como('encargada', 'post', `/api/ventas/pedidos/${numero}/facturar`)
        .send({ formaPago: 'contado', versionEsperada: await version(numero) })
        .expect(201);

      await esperarHasta(function () {
        return contar(encargada, 'pedidos') === 1 && contar(distribuidor, 'pedidos') === 1;
      });
      expect(await pendientes('encargada')).toBe(antesEncargada - 1);
      expect(await pendientes('distribuidor')).toBe(antesDistribuidor - 1);
    });

    it('al cancelar un pedido avisa y el contador baja; un cancelado no cuenta', async function () {
      const numero = await crearDelCliente();
      const encargada = await conectarListo('encargada');
      const antes = await pendientes('encargada');

      await como('cliente', 'post', `/api/ventas/mis-pedidos/${numero}/cancelar`)
        .send({ versionEsperada: await version(numero) })
        .expect(200);

      await esperarHasta(function () {
        return contar(encargada, 'pedidos') === 1;
      });
      expect(await pendientes('encargada')).toBe(antes - 1);
    });

    it('un pedido fallido no avisa', async function () {
      const encargada = await conectarListo('encargada');

      await como('cliente', 'post', '/api/ventas/pedidos')
        .send({
          lineas: [{ ...lineas()[0], cantidad: respaldo.stockActual + 1000 }],
          claveIdempotencia: randomUUID(),
        })
        .expect(409);

      await esperar(ESPERA_SIN_EVENTOS_MS);
      expect(contar(encargada, 'pedidos')).toBe(0);
    });
  });

  describe('reconexión y cierre', function () {
    it('al reconectar avisa de nuevo para resincronizar lo ocurrido mientras estaba desconectado', async function () {
      const primera = await conectarListo('encargada');
      const antes = await pendientes('encargada');
      primera.solicitud.destroy();

      await crearDelCliente();
      const segunda = await conectarListo('encargada');

      expect(segunda.eventos).toEqual(['conectado']);
      expect(await pendientes('encargada')).toBe(antes + 1);
    });

    it('al desconectarse libera la suscripción del servidor', async function () {
      const base = oyentes();
      const conexion = await conectarListo('encargada');
      await esperarHasta(function () {
        return oyentes() === base + 1;
      });

      conexion.solicitud.destroy();

      await esperarHasta(function () {
        return oyentes() === base;
      });
    });
  });
});
