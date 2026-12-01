import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { limpiarExcepciones } from './excepciones-prueba';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-cuadre-1';
const PREFIJO_TELEFONO = '3990023';
const RUTA = '/api/finanzas/cuadres';

describe('Registro de cuadres de efectivo eliminado (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idDueno: number;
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

  function registrar(cuerpo: object, token = tokenEncargada) {
    return request(app.getHttpServer())
      .post(RUTA)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cuadre e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  async function crearFactura(estado: 'pendiente' | 'anulada' = 'pendiente') {
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: repartidor.id,
        total: 100000,
        fechaEntrega: new Date(),
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    return prisma.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total: 100000,
        saldo: 100000,
        estado,
      },
    });
  }

  async function prepararEfectivo() {
    const vigente = await crearFactura();
    const anulada = await crearFactura('anulada');
    for (const factura of [vigente, anulada]) {
      await prisma.pago.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          facturaId: factura.id,
          monto: 10000,
          medio: 'efectivo',
          recibidoPorId: repartidor.id,
        },
      });
    }
    return [vigente.id, anulada.id];
  }

  async function foto(facturaIds: number[]) {
    return {
      facturas: await prisma.factura.findMany({
        where: { id: { in: facturaIds } },
        orderBy: { id: 'asc' },
      }),
      pagos: await prisma.pago.findMany({
        where: { facturaId: { in: facturaIds } },
        orderBy: { id: 'asc' },
      }),
      cuadres: await prisma.cuadreEfectivo.findMany({ orderBy: { id: 'asc' } }),
    };
  }

  async function limpiar() {
    const ids = [...pedidos];
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await limpiarExcepciones();
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { distribuidor: usuario } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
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
    idDueno = (
      await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial(process.env.SEMILLA_DUENO_TELEFONO as string),
      })
    ).id;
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

  it.each([
    [
      'el dueño',
      function () {
        return tokenDueno;
      },
    ],
    [
      'la encargada',
      function () {
        return tokenEncargada;
      },
    ],
    [
      'el empacador',
      function () {
        return tokenEmpacador;
      },
    ],
    [
      'el distribuidor',
      function () {
        return tokenDistribuidor;
      },
    ],
    [
      'el cliente',
      function () {
        return tokenCliente;
      },
    ],
  ])('%s recibe 404 y no se crea cuadre ni cambian pagos o saldos', async function (_caso, token) {
    const facturas = await prepararEfectivo();
    const antes = await foto(facturas);

    const respuesta = await registrar(
      { repartidorId: repartidor.id, montoEntregado: 20000 },
      token(),
    ).expect(404);

    expect(respuesta.body).toMatchObject({ statusCode: 404 });
    expect(respuesta.body).not.toHaveProperty('id');
    expect(await foto(facturas)).toEqual(antes);
  });

  it('el desarrollador, con todos los permisos, tampoco registra cuadres', async function () {
    const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');
    const facturas = await prepararEfectivo();
    const antes = await foto(facturas);

    await registrar(
      { repartidorId: repartidor.id, montoEntregado: 20000 },
      desarrollador.token,
    ).expect(404);

    expect(await foto(facturas)).toEqual(antes);
  });

  it.each([
    ['vacío', {}],
    ['con datos inválidos', { repartidorId: 'abc', montoEntregado: -1 }],
    ['con campos calculados', { repartidorId: 1, montoEntregado: 1, montoEsperado: 1 }],
  ])('un cuerpo %s también recibe 404 sin escribir nada', async function (_caso, cuerpo) {
    const facturas = await prepararEfectivo();
    const antes = await foto(facturas);

    await registrar(cuerpo, tokenDueno).expect(404);

    expect(await foto(facturas)).toEqual(antes);
  });

  it('sin sesión tampoco existe la ruta y no se escribe nada', async function () {
    const facturas = await prepararEfectivo();
    const antes = await foto(facturas);

    await request(app.getHttpServer())
      .post(RUTA)
      .send({ repartidorId: repartidor.id, montoEntregado: 1 })
      .expect(404);

    expect(await foto(facturas)).toEqual(antes);
  });

  it('el cuadre histórico y sus pagos se conservan aunque su detalle ya no se consulte', async function () {
    const factura = await crearFactura();
    const cuadre = await prisma.cuadreEfectivo.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        distribuidorId: repartidor.id,
        recibidoPorId: idDueno,
        montoEsperado: 10000,
        montoEntregado: 9000,
        diferencia: -1000,
      },
    });
    const pago = await prisma.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId: factura.id,
        monto: 10000,
        medio: 'efectivo',
        recibidoPorId: repartidor.id,
        confirmado: true,
        confirmadoPorId: idDueno,
        cuadreId: cuadre.id,
      },
    });
    await registrar({ repartidorId: repartidor.id, montoEntregado: 0 }, tokenDueno).expect(404);

    await request(app.getHttpServer())
      .get(`${RUTA}?repartidorId=${repartidor.id}`)
      .set('Authorization', `Bearer ${tokenDueno}`)
      .expect(404);
    const detalle = await request(app.getHttpServer())
      .get(`${RUTA}/${cuadre.id}`)
      .set('Authorization', `Bearer ${tokenDueno}`)
      .expect(404);

    expect(detalle.body).not.toHaveProperty('pagos');
    expect(
      (await prisma.pago.findMany({ where: { cuadreId: cuadre.id } })).map(function (fila) {
        return fila.id;
      }),
    ).toEqual([pago.id]);
    expect(await prisma.pago.findUniqueOrThrow({ where: { id: pago.id } })).toEqual(pago);
    expect(await prisma.cuadreEfectivo.findUniqueOrThrow({ where: { id: cuadre.id } })).toEqual(
      cuadre,
    );
  });
});
