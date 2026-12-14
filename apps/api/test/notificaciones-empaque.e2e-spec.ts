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
const PREFIJO_ENDPOINT = 'https://fcm.googleapis.com/fcm/send/empaque-e2e-';
const PREFIJO_TELEFONO = '3990031';
const CONTRASENA_PRUEBA = 'clave-empaque-e2e';
const P256DH = 'B'.repeat(87);
const AUTH = 'a'.repeat(22);
const ESPERA_SIN_ENVIOS_MS = 300;

function endpoint(nombre: string): string {
  return `${PREFIJO_ENDPOINT}${nombre}`;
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

describe('Notificaciones push de pedidos listos para empacar (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  const proveedor = {
    clavePublica: jest.fn<string | null, []>(),
    enviar: jest.fn<Promise<void>, [DestinoPush, string]>(),
  };
  const tokens: Record<string, string> = {};
  const ids: Record<string, number> = {};
  let idCliente: number;
  let linea: { varianteId: number; precio: number };
  let respaldo: { stockActual: number; stockReservado: number };
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(quien: string, metodo: 'get' | 'post' | 'put', ruta: string) {
    return request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${tokens[quien]}`);
  }

  function enviados(): string[] {
    return proveedor.enviar.mock.calls.map(function ([destino]) {
      return destino.endpoint;
    });
  }

  function cargas(): NotificacionPush[] {
    return proveedor.enviar.mock.calls.map(function ([, carga]) {
      return JSON.parse(carga) as NotificacionPush;
    });
  }

  function suscribirEnBase(quien: string) {
    return prisma.suscripcionPush.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        usuarioId: ids[quien],
        endpoint: endpoint(quien),
        p256dh: P256DH,
        auth: AUTH,
      },
    });
  }

  async function crearPedido(): Promise<number> {
    const respuesta = await como('cliente', 'post', '/api/ventas/pedidos')
      .send({
        lineas: [{ varianteId: linea.varianteId, cantidad: 1, precioEsperado: linea.precio }],
        claveIdempotencia: randomUUID(),
      })
      .expect(201);
    const { id, numero } = respuesta.body as { id: number; numero: number };
    idsPedidos.add(id);
    return numero;
  }

  async function facturar(numero: number, estado = 201) {
    const detalle = await como('encargada', 'get', `/api/ventas/pedidos/${numero}`).expect(200);
    return como('encargada', 'post', `/api/ventas/pedidos/${numero}/facturar`)
      .send({
        formaPago: 'contado',
        versionEsperada: (detalle.body as { version: string }).version,
      })
      .expect(estado);
  }

  async function crearUsuario(sufijo: string, rol: 'empacador' | 'distribuidor' | 'desarrollador') {
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Empaque e2e ${sufijo}`,
        telefono: `${PREFIJO_TELEFONO}${sufijo}`,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return usuario.id;
  }

  async function limpiarUsuarios() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ProveedorPush)
      .useValue(proveedor)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarUsuarios();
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
    ids.desarrollador = await crearUsuario('01', 'desarrollador');
    ids.empacadorSinPermiso = await crearUsuario('02', 'empacador');
    ids.distribuidorConPermiso = await crearUsuario('03', 'distribuidor');
    ids.empacadorInactivo = await crearUsuario('04', 'empacador');
    await prisma.usuario.update({ where: { id: ids.empacadorInactivo }, data: { activo: false } });
    await ajustarPermisosDePrueba({
      data: [
        {
          usuarioId: ids.empacadorSinPermiso,
          permiso: 'empaque.gestionar',
          tipo: 'quitado',
          asignadoPorId: ids.desarrollador,
        },
        {
          usuarioId: ids.distribuidorConPermiso,
          permiso: 'empaque.gestionar',
          tipo: 'concedido',
          asignadoPorId: ids.desarrollador,
        },
      ],
    });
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

  beforeEach(async function () {
    proveedor.clavePublica.mockReset();
    proveedor.clavePublica.mockReturnValue('clave-publica-e2e');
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
    const pedidos = [...idsPedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: pedidos } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: pedidos } } });
    await prisma.pedido.deleteMany({ where: { id: { in: pedidos } } });
    idsPedidos.clear();
    await prisma.variante.update({ where: { id: linea.varianteId }, data: respaldo });
  });

  afterAll(async function () {
    await limpiarUsuarios();
    await app.close();
  });

  describe('suscripción', function () {
    it('el empacador puede consultar la configuración y suscribir su dispositivo', async function () {
      await como('empacador', 'get', '/api/push/configuracion').expect(200);
      await como('empacador', 'put', '/api/push/suscripcion')
        .send({ endpoint: endpoint('empacador'), p256dh: P256DH, auth: AUTH })
        .expect(204);

      const guardada = await prisma.suscripcionPush.findUniqueOrThrow({
        where: { endpoint: endpoint('empacador') },
      });
      expect(guardada.usuarioId).toBe(ids.empacador);
    });
  });

  describe('envío', function () {
    beforeEach(async function () {
      for (const quien of [
        'dueno',
        'encargada',
        'empacador',
        'distribuidor',
        'cliente',
        'desarrollador',
        'empacadorSinPermiso',
        'distribuidorConPermiso',
        'empacadorInactivo',
      ]) {
        await suscribirEnBase(quien);
      }
    });

    it('al facturar avisa una sola vez a quienes tienen empaque.gestionar efectivo', async function () {
      const numero = await crearPedido();
      await esperar(ESPERA_SIN_ENVIOS_MS);
      proveedor.enviar.mockClear();

      await facturar(numero);

      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length >= 3;
      });
      await esperar(ESPERA_SIN_ENVIOS_MS);
      expect(enviados().sort()).toEqual(
        [
          endpoint('empacador'),
          endpoint('desarrollador'),
          endpoint('distribuidorConPermiso'),
        ].sort(),
      );
      for (const carga of cargas()) {
        expect(carga).toEqual({
          titulo: `Pedido #${numero} listo para empacar`,
          cuerpo: 'Ya está facturado. Ábrelo en la bandeja de empaque.',
          url: '/empaque',
          etiqueta: `empaque-${numero}`,
        });
      }
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const texto = JSON.stringify(proveedor.enviar.mock.calls);
      expect(texto).not.toContain(cliente.nombre);
      expect(texto).not.toContain(cliente.telefono);
      expect(texto).not.toContain(cliente.direccion);
    });

    it('crear el pedido no avisa a empaque: aún está pendiente', async function () {
      await crearPedido();

      await esperarHasta(function () {
        return proveedor.enviar.mock.calls.length > 0;
      });
      await esperar(ESPERA_SIN_ENVIOS_MS);
      expect(enviados()).not.toContain(endpoint('empacador'));
      expect(
        cargas().every(function (carga) {
          return carga.titulo === 'Pedido nuevo';
        }),
      ).toBe(true);
    });

    it('reintentar la facturación o facturar un pedido cancelado no vuelve a avisar', async function () {
      const numero = await crearPedido();
      await facturar(numero);
      await esperarHasta(function () {
        return cargas().some(function (carga) {
          return carga.url === '/empaque';
        });
      });
      await esperar(ESPERA_SIN_ENVIOS_MS);
      proveedor.enviar.mockClear();

      await facturar(numero, 200);
      const otro = await crearPedido();
      await esperar(ESPERA_SIN_ENVIOS_MS);
      proveedor.enviar.mockClear();
      const detalle = await como('cliente', 'get', `/api/ventas/mis-pedidos/${otro}`).expect(200);
      await como('cliente', 'post', `/api/ventas/mis-pedidos/${otro}/cancelar`)
        .send({ versionEsperada: (detalle.body as { version: string }).version })
        .expect(200);
      await facturar(otro, 409);

      await esperar(ESPERA_SIN_ENVIOS_MS);
      expect(
        cargas().filter(function (carga) {
          return carga.url === '/empaque';
        }),
      ).toEqual([]);
    });

    it('elimina las suscripciones vencidas del empacador sin afectar la facturación', async function () {
      proveedor.enviar.mockImplementation(function (destino) {
        return destino.endpoint === endpoint('empacador')
          ? Promise.reject(new ErrorProveedorPush(410, 'Gone'))
          : Promise.resolve();
      });
      const numero = await crearPedido();

      await facturar(numero);

      await esperarHasta(function () {
        return enviados().includes(endpoint('empacador'));
      });
      let restante = 1;
      await esperarHasta(function () {
        void prisma.suscripcionPush
          .count({ where: { endpoint: endpoint('empacador') } })
          .then(function (total) {
            restante = total;
          });
        return restante === 0;
      });
      expect(await prisma.factura.count({ where: { pedido: { numero } } })).toBe(1);
    });
  });
});
