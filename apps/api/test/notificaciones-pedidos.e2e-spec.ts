import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { NotificacionPush, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  ErrorProveedorPush,
  ProveedorPush,
  type DestinoPush,
} from './../src/comun/push/proveedor-push';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CLAVE_PUBLICA = 'clave-publica-e2e';
const TELEFONO_DESARROLLADOR = '3990011001';
const CONTRASENA_DESARROLLADOR = 'clave-push-e2e';
const PREFIJO_ENDPOINT = 'https://fcm.googleapis.com/fcm/send/e2e-';
const P256DH = 'B'.repeat(87);
const AUTH = 'a'.repeat(22);
const ESPERA_SIN_ENVIOS_MS = 300;

interface Linea {
  varianteId: number;
  precio: number;
  respaldo: { stockActual: number; stockReservado: number };
}

function endpoint(nombre: string): string {
  return `${PREFIJO_ENDPOINT}${nombre}`;
}

async function esperarHasta(condicion: () => boolean, maximoMs = 3000): Promise<void> {
  const limite = Date.now() + maximoMs;
  while (!condicion()) {
    if (Date.now() > limite) {
      throw new Error('La condición no se cumplió a tiempo');
    }
    await new Promise(function (resolver) {
      setTimeout(resolver, 20);
    });
  }
}

function esperar(ms: number): Promise<void> {
  return new Promise(function (resolver) {
    setTimeout(resolver, ms);
  });
}

describe('Notificaciones push de pedidos nuevos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  const proveedor = {
    clavePublica: jest.fn<string | null, []>(),
    enviar: jest.fn<Promise<void>, [DestinoPush, string]>(),
  };
  const tokens: Record<string, string> = {};
  const ids: Record<string, number> = {};
  let idCliente: number;
  const lineas: Linea[] = [];
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(quien: string, metodo: 'get' | 'post' | 'put' | 'delete', ruta: string) {
    return request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${tokens[quien]}`);
  }

  function enviados(): string[] {
    return proveedor.enviar.mock.calls.map(function ([destino]) {
      return destino.endpoint;
    });
  }

  function suscribirEnBase(quien: string, nombre = quien) {
    return prisma.suscripcionPush.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        usuarioId: ids[quien],
        endpoint: endpoint(nombre),
        p256dh: P256DH,
        auth: AUTH,
      },
    });
  }

  function lineasPedido(cantidad = 1) {
    return [{ varianteId: lineas[0].varianteId, cantidad, precioEsperado: lineas[0].precio }];
  }

  async function crearPedidoCliente(estado: number, clave = randomUUID(), cantidad = 1) {
    const respuesta = await como('cliente', 'post', '/api/ventas/pedidos')
      .send({ lineas: lineasPedido(cantidad), claveIdempotencia: clave })
      .expect(estado);
    if (estado < 300) {
      idsPedidos.add((respuesta.body as { id: number }).id);
    }
    return respuesta;
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ProveedorPush)
      .useValue(proveedor)
      .compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await prisma.usuario.deleteMany({ where: { telefono: TELEFONO_DESARROLLADOR } });
    const desarrollador = await prisma.usuario.create({
      data: {
        nombre: 'Desarrollador push e2e',
        telefono: TELEFONO_DESARROLLADOR,
        ...(await asignacionDeRol('desarrollador')),
        contrasenaHash: await hash(CONTRASENA_DESARROLLADOR, 4),
      },
    });
    ids.desarrollador = desarrollador.id;
    tokens.desarrollador = await entrar(TELEFONO_DESARROLLADOR, CONTRASENA_DESARROLLADOR);
    const telefonos: Record<string, string> = {
      dueno: process.env.SEMILLA_DUENO_TELEFONO as string,
      encargada: '3000000001',
      empacador: '3000000002',
      distribuidor: '3000000003',
      cliente: '3000000004',
    };
    for (const [quien, telefono] of Object.entries(telefonos)) {
      tokens[quien] = await entrar(telefono);
      ids[quien] = (
        await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial(telefono) })
      ).id;
    }
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { usuarioId: ids.cliente } })).id;
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    const vigente = await prisma.precio.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' }, vigenteDesde: { lte: new Date() } },
      orderBy: { vigenteDesde: 'desc' },
    });
    lineas.push({
      varianteId: variante.id,
      precio: Number(vigente.precio),
      respaldo: { stockActual: variante.stockActual, stockReservado: variante.stockReservado },
    });
  });

  beforeEach(async function () {
    proveedor.clavePublica.mockReset();
    proveedor.clavePublica.mockReturnValue(CLAVE_PUBLICA);
    proveedor.enviar.mockReset();
    proveedor.enviar.mockResolvedValue(undefined);
    await prisma.suscripcionPush.deleteMany({
      where: { endpoint: { startsWith: PREFIJO_ENDPOINT } },
    });
  });

  afterEach(async function () {
    await prisma.suscripcionPush.deleteMany({
      where: { endpoint: { startsWith: PREFIJO_ENDPOINT } },
    });
    await quitarAjustesDePrueba({
      where: { usuarioId: ids.distribuidor, permiso: 'pedidos.ver_todos' },
    });
    const pedidos = [...idsPedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: pedidos } } });
    await prisma.pedido.deleteMany({ where: { id: { in: pedidos } } });
    idsPedidos.clear();
    for (const linea of lineas) {
      await prisma.variante.update({ where: { id: linea.varianteId }, data: linea.respaldo });
    }
  });

  afterAll(async function () {
    await quitarAjustesDePrueba({ where: { asignadoPorId: ids.desarrollador } });
    await prisma.usuario.deleteMany({ where: { telefono: TELEFONO_DESARROLLADOR } });
    await app.close();
  });

  describe('configuración y suscripciones', function () {
    it('entrega solo la clave pública', async function () {
      const respuesta = await como('encargada', 'get', '/api/push/configuracion').expect(200);

      expect(respuesta.body).toEqual({ clavePublica: CLAVE_PUBLICA });
      expect(respuesta.text).not.toMatch(/privad|private/i);
    });

    it.each(['desarrollador', 'dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'])(
      'el %s consulta la configuración y suscribe su dispositivo a su propia cuenta',
      async function (quien) {
        const configuracion = await como(quien, 'get', '/api/push/configuracion').expect(200);
        await como(quien, 'put', '/api/push/suscripcion')
          .send({ endpoint: endpoint(quien), p256dh: P256DH, auth: AUTH })
          .expect(204);

        expect(configuracion.body).toEqual({ clavePublica: CLAVE_PUBLICA });
        const guardada = await prisma.suscripcionPush.findUniqueOrThrow({
          where: { endpoint: endpoint(quien) },
        });
        expect(guardada.usuarioId).toBe(ids[quien]);
      },
    );

    it('registrar la suscripción no da acceso a funciones que el rol no tiene', async function () {
      await como('cliente', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('cliente'), p256dh: P256DH, auth: AUTH })
        .expect(204);

      await como('cliente', 'get', '/api/ventas/pedidos/resumen').expect(403);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get('/api/push/configuracion').expect(401);
      await request(app.getHttpServer())
        .put('/api/push/suscripcion')
        .send({ endpoint: endpoint('anonimo'), p256dh: P256DH, auth: AUTH })
        .expect(401);
      await request(app.getHttpServer())
        .delete('/api/push/suscripcion')
        .send({ endpoint: endpoint('anonimo') })
        .expect(401);
    });

    it('guarda la suscripción ligada al usuario de la sesión', async function () {
      await como('encargada', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('encargada'), p256dh: P256DH, auth: AUTH })
        .expect(204);

      const guardada = await prisma.suscripcionPush.findUniqueOrThrow({
        where: { endpoint: endpoint('encargada') },
      });
      expect(guardada).toMatchObject({ usuarioId: ids.encargada, p256dh: P256DH, auth: AUTH });
    });

    it('no acepta un usuarioId en el cuerpo', async function () {
      await como('encargada', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('ajena'), p256dh: P256DH, auth: AUTH, usuarioId: ids.dueno })
        .expect(400);

      expect(await prisma.suscripcionPush.count({ where: { endpoint: endpoint('ajena') } })).toBe(
        0,
      );
    });

    it.each([
      ['un endpoint que no es de un servicio push', { endpoint: 'https://example.com/x' }],
      ['un endpoint http', { endpoint: 'http://fcm.googleapis.com/fcm/send/x' }],
      ['claves con formato inválido', { p256dh: 'corta', auth: '***' }],
      ['campos faltantes', { p256dh: undefined }],
    ])('rechaza con 400 %s', async function (_caso, cambios) {
      await como('encargada', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('invalida'), p256dh: P256DH, auth: AUTH, ...cambios })
        .expect(400);
    });

    it('si otro usuario registra el mismo dispositivo, la suscripción pasa a ese usuario', async function () {
      await suscribirEnBase('encargada', 'compartido');

      await como('dueno', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('compartido'), p256dh: P256DH, auth: AUTH })
        .expect(204);

      const filas = await prisma.suscripcionPush.findMany({
        where: { endpoint: endpoint('compartido') },
      });
      expect(filas).toHaveLength(1);
      expect(filas[0].usuarioId).toBe(ids.dueno);
    });

    it('cada usuario solo puede eliminar sus propias suscripciones', async function () {
      await suscribirEnBase('encargada');

      await como('dueno', 'delete', '/api/push/suscripcion')
        .send({ endpoint: endpoint('encargada') })
        .expect(204);
      expect(
        await prisma.suscripcionPush.count({ where: { endpoint: endpoint('encargada') } }),
      ).toBe(1);

      await como('encargada', 'delete', '/api/push/suscripcion')
        .send({ endpoint: endpoint('encargada') })
        .expect(204);
      expect(
        await prisma.suscripcionPush.count({ where: { endpoint: endpoint('encargada') } }),
      ).toBe(0);
    });

    it('sin claves VAPID en el servidor no guarda suscripciones', async function () {
      proveedor.clavePublica.mockReturnValue(null);

      const configuracion = await como('encargada', 'get', '/api/push/configuracion').expect(200);
      await como('encargada', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('encargada'), p256dh: P256DH, auth: AUTH })
        .expect(409);

      expect(configuracion.body).toEqual({ clavePublica: null });
    });
  });

  describe('envío al crear un pedido', function () {
    beforeEach(async function () {
      for (const quien of [
        'dueno',
        'encargada',
        'desarrollador',
        'distribuidor',
        'cliente',
        'empacador',
      ]) {
        await suscribirEnBase(quien);
      }
    });

    it('un pedido confirmado del cliente notifica solo a quienes ven todos los pedidos', async function () {
      const respuesta = await crearPedidoCliente(201);
      const numero = (respuesta.body as { numero: number }).numero;

      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length >= 3;
      });
      await esperar(ESPERA_SIN_ENVIOS_MS);
      expect(enviados().sort()).toEqual(
        [endpoint('desarrollador'), endpoint('dueno'), endpoint('encargada')].sort(),
      );
      const carga = JSON.parse(proveedor.enviar.mock.calls[0][1]) as NotificacionPush;
      expect(carga).toEqual({
        titulo: 'Pedido nuevo',
        cuerpo: `Llegó el pedido #${numero}`,
        url: `/pedidos/${numero}`,
        etiqueta: `pedido-${numero}`,
      });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      expect(proveedor.enviar.mock.calls[0][1]).not.toContain(cliente.nombre);
      expect(proveedor.enviar.mock.calls[0][1]).not.toContain(cliente.telefono);
    });

    it('un distribuidor con pedidos.ver_todos concedido también recibe el aviso', async function () {
      await ajustarPermisosDePrueba({
        data: {
          usuarioId: ids.distribuidor,
          permiso: 'pedidos.ver_todos',
          tipo: 'concedido',
          asignadoPorId: ids.desarrollador,
        },
      });

      await crearPedidoCliente(201);

      await esperarHasta(function () {
        return enviados().includes(endpoint('distribuidor'));
      });
    });

    it('el pedido que crea la encargada a nombre de un cliente no le llega a ella', async function () {
      await como('encargada', 'post', '/api/ventas/pedidos/por-cliente')
        .send({ clienteId: idCliente, lineas: lineasPedido(), claveIdempotencia: randomUUID() })
        .expect(201)
        .then(function (respuesta) {
          idsPedidos.add((respuesta.body as { id: number }).id);
        });

      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length >= 2;
      });
      await esperar(ESPERA_SIN_ENVIOS_MS);
      expect(enviados().sort()).toEqual([endpoint('desarrollador'), endpoint('dueno')].sort());
    });

    it('un pedido fallido no envía notificaciones', async function () {
      await crearPedidoCliente(409, randomUUID(), lineas[0].respaldo.stockActual + 1000);
      await como('cliente', 'post', '/api/ventas/pedidos')
        .send({
          lineas: [{ ...lineasPedido()[0], precioEsperado: lineas[0].precio + 1 }],
          claveIdempotencia: randomUUID(),
        })
        .expect(409);

      await esperar(ESPERA_SIN_ENVIOS_MS);
      expect(proveedor.enviar).not.toHaveBeenCalled();
    });

    it('un reintento idempotente no vuelve a notificar', async function () {
      const clave = randomUUID();
      await crearPedidoCliente(201, clave);
      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length >= 3;
      });

      await crearPedidoCliente(200, clave);

      await esperar(ESPERA_SIN_ENVIOS_MS);
      expect(proveedor.enviar).toHaveBeenCalledTimes(3);
    });

    it('la respuesta no espera al proveedor push', async function () {
      proveedor.enviar.mockReturnValue(new Promise(function () {}));

      const inicio = Date.now();
      await crearPedidoCliente(201);

      expect(Date.now() - inicio).toBeLessThan(2000);
    });

    it('si el proveedor falla, el pedido se guarda y elimina solo las suscripciones expiradas', async function () {
      proveedor.enviar.mockImplementation(function (destino) {
        if (destino.endpoint === endpoint('dueno')) {
          return Promise.reject(new ErrorProveedorPush(410, 'Gone'));
        }
        if (destino.endpoint === endpoint('encargada')) {
          return Promise.reject(new ErrorProveedorPush(500, 'Error'));
        }
        return Promise.resolve();
      });

      const respuesta = await crearPedidoCliente(201);

      expect(
        await prisma.pedido.count({ where: { id: (respuesta.body as { id: number }).id } }),
      ).toBe(1);
      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length >= 3;
      });
      let restantes: string[] = [];
      await esperarHasta(function () {
        void prisma.suscripcionPush
          .findMany({ where: { endpoint: { startsWith: PREFIJO_ENDPOINT } } })
          .then(function (filas) {
            restantes = filas.map(function (fila) {
              return fila.endpoint;
            });
          });
        return restantes.length > 0 && !restantes.includes(endpoint('dueno'));
      });
      expect(restantes).toContain(endpoint('encargada'));
      expect(restantes).toContain(endpoint('desarrollador'));
    });

    it('un usuario desactivado no recibe notificaciones', async function () {
      await prisma.usuario.update({ where: { id: ids.dueno }, data: { activo: false } });
      try {
        await crearPedidoCliente(201);
        await esperarHasta(function () {
          return proveedor.enviar.mock.calls.length >= 2;
        });
        await esperar(ESPERA_SIN_ENVIOS_MS);
        expect(enviados()).not.toContain(endpoint('dueno'));
      } finally {
        await prisma.usuario.update({ where: { id: ids.dueno }, data: { activo: true } });
      }
    });
  });
});
