import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { EstadoPedido, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  HOST_EMPRESA_B,
  borrarExcepcionesDeFacturas,
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { numeroFacturaNueva, numeroPedidoNuevo } from './numeracion-prueba';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';
import type { PrismaClient } from './../src/generated/prisma/client';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-finanzas.e2e-spec.ts';
const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const TABLAS_FINANZAS = [
  'pedidos',
  'facturas',
  'factura_cuotas',
  'pagos',
  'cuadres_efectivo',
  'excepciones_pago',
  'excepciones_pago_eventos',
  'reembolsos_pago',
];
const MARCAS_B = ['aislamiento B', 'Usuario B'];
const ID_INEXISTENTE = 2147483647;
const NUMERO_BASE_B = 910000;
const MARCA_PEDIDO_A = 'Pedido A de aislamiento de finanzas';

type Metodo = 'get' | 'post';
type Rol = 'encargada' | 'distribuidor';

const TELEFONOS_A: Record<Rol, string> = {
  encargada: '3000000001',
  distribuidor: '3000000003',
};

describe('Aislamiento de finanzas, cobros y excepciones entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  const tokens = {} as Record<Rol, string>;
  let facturaCobrableB: number;
  let transferenciaB: number;
  let excepcionB: number;
  let excepcionA: number;
  let encargadaA: number;
  let huellaInicial: Record<string, string>;

  function como(rol: Rol, metodo: Metodo, ruta: string) {
    return request(app.getHttpServer())
      [metodo](`/api/finanzas${ruta}`)
      .set('Authorization', `Bearer ${tokens[rol]}`)
      .set('Host', hostDeToken(tokens[rol]));
  }

  async function huellaB(): Promise<Record<string, string>> {
    const resultado: Record<string, string> = {};
    for (const tabla of TABLAS_FINANZAS) {
      const [fila] = await prisma.$queryRawUnsafe<{ huella: string }[]>(
        `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t WHERE t."empresa_id" = $1`,
        semilla.empresaId,
      );
      resultado[tabla] = fila.huella;
    }
    return resultado;
  }

  function sinDatosDeB(cuerpo: unknown): void {
    const texto = JSON.stringify(cuerpo);
    for (const marca of MARCAS_B) {
      expect(texto).not.toContain(marca);
    }
  }

  async function noEncontrado(peticion: request.Test): Promise<void> {
    const respuesta = await peticion;
    expect(respuesta.status).toBe(404);
    sinDatosDeB(respuesta.body);
  }

  async function listaSinB(peticion: request.Test): Promise<void> {
    const respuesta = await peticion;
    expect(respuesta.status).toBe(200);
    sinDatosDeB(respuesta.body);
  }

  async function crearPedidoFacturaB(
    numero: number,
    estadoPedido: EstadoPedido,
    factura: { estado: 'pendiente' | 'pagada' | 'anulada'; saldo: string },
  ): Promise<number> {
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: semilla.empresaId,
        numero,
        clienteId: semilla.clienteId,
        creadoPorId: semilla.usuarios.encargada.id,
        distribuidorId: semilla.usuarios.distribuidor.id,
        estado: estadoPedido,
        total: '10000',
        fechaEntrega: new Date(),
      },
    });
    const creada = await prisma.factura.create({
      data: {
        empresaId: semilla.empresaId,
        numero,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total: '10000',
        saldo: factura.saldo,
        estado: factura.estado,
      },
    });
    return creada.id;
  }

  function accion(id: number, cuerpo: Record<string, unknown> = {}) {
    return como('encargada', 'post', `/excepciones-pago/${id}/acciones`).send({
      accion: 'registrado_por_error',
      nota: 'Acción tomada por A',
      fechaHecho: new Date().toISOString(),
      versionEsperada: 1,
      claveIdempotencia: randomUUID(),
      ...cuerpo,
    });
  }

  const CASOS: Record<string, () => Promise<void>> = {
    'GET /api/finanzas/cobros/facturas': async function () {
      await listaSinB(como('encargada', 'get', '/cobros/facturas'));
      await listaSinB(como('encargada', 'get', '/cobros/facturas?busqueda=aislamiento'));
      await listaSinB(como('distribuidor', 'get', '/cobros/facturas'));
    },
    'GET /api/finanzas/cobros/facturas-completadas': async function () {
      await listaSinB(como('encargada', 'get', '/cobros/facturas-completadas'));
      await listaSinB(
        como('encargada', 'get', '/cobros/facturas-completadas?busqueda=aislamiento'),
      );
    },
    'GET /api/finanzas/cobros/historial': async function () {
      await listaSinB(como('encargada', 'get', '/cobros/historial'));
      await listaSinB(como('encargada', 'get', '/cobros/historial?busqueda=aislamiento'));
      await listaSinB(como('distribuidor', 'get', '/cobros/historial'));
    },
    'GET /api/finanzas/facturas/:numero/cobro': async function () {
      await noEncontrado(como('encargada', 'get', `/facturas/${facturaCobrableB}/cobro`));
      await noEncontrado(como('distribuidor', 'get', `/facturas/${facturaCobrableB}/cobro`));
    },
    'POST /api/finanzas/facturas/:numero/pagos': async function () {
      for (const rol of ['encargada', 'distribuidor'] as Rol[]) {
        await noEncontrado(
          como(rol, 'post', `/facturas/${facturaCobrableB}/pagos`).send({
            monto: 1000,
            medio: 'efectivo',
            claveIdempotencia: randomUUID(),
          }),
        );
      }
    },
    'POST /api/finanzas/pagos/:id/confirmar': async function () {
      await noEncontrado(como('encargada', 'post', `/pagos/${transferenciaB}/confirmar`));
    },
    'GET /api/finanzas/excepciones-pago/:id': async function () {
      await noEncontrado(como('encargada', 'get', `/excepciones-pago/${excepcionB}`));
    },
    'POST /api/finanzas/excepciones-pago/:id/acciones': async function () {
      await noEncontrado(accion(excepcionB));
      const conReceptor = function (recibidoPorId: number) {
        return accion(excepcionA, {
          accion: 'entregar_a_bodega',
          entregadoPorId: encargadaA,
          recibidoPorId,
        });
      };
      const deB = await conReceptor(semilla.usuarios.encargada.id);
      const inexistente = await conReceptor(ID_INEXISTENTE);
      expect(deB.status).toBeLessThan(500);
      expect([deB.status, deB.body]).toEqual([inexistente.status, inexistente.body]);
      sinDatosDeB(deB.body);
    },
  };

  async function crearExcepcionA(): Promise<number> {
    const cliente = await prisma.cliente.findFirstOrThrow({
      where: { empresaId: EMPRESA_INICIAL_ID, activo: true },
      orderBy: { id: 'asc' },
    });
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: cliente.id,
        creadoPorId: encargadaA,
        estado: 'cancelado',
        total: '10000',
        nota: MARCA_PEDIDO_A,
      },
    });
    const factura = await prisma.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroFacturaNueva(prisma),
        pedidoId: pedido.id,
        formaPago: 'contado',
        total: '10000',
        saldo: '10000',
        estado: 'anulada',
      },
    });
    const pago = await prisma.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId: factura.id,
        monto: '5000',
        medio: 'efectivo',
        recibidoPorId: encargadaA,
      },
    });
    const excepcion = await prisma.excepcionPago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pagoId: pago.id,
        facturaId: factura.id,
        custodia: 'persona',
        custodioId: encargadaA,
        abiertaEn: new Date(),
        abiertaPorId: encargadaA,
      },
    });
    await prisma.excepcionPagoEvento.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        excepcionId: excepcion.id,
        tipo: 'abierta',
        registradoPorId: encargadaA,
        custodiaResultante: 'persona',
        custodioResultanteId: encargadaA,
        fechaHecho: new Date(),
      },
    });
    return excepcion.id;
  }

  async function limpiarA(): Promise<void> {
    const pedidos = await prisma.pedido.findMany({
      where: { empresaId: EMPRESA_INICIAL_ID, nota: MARCA_PEDIDO_A },
      select: { id: true },
    });
    const ids = pedidos.map(function (pedido) {
      return pedido.id;
    });
    const factura = { pedidoId: { in: ids } };
    await clientePropietario().$transaction(async function (tx) {
      const facturas = await tx.factura.findMany({ where: factura, select: { id: true } });
      await borrarExcepcionesDeFacturas(
        tx,
        facturas.map(function (fila) {
          return fila.id;
        }),
      );
      await tx.pago.deleteMany({ where: { factura } });
      await tx.factura.deleteMany({ where: factura });
      await tx.pedido.deleteMany({ where: { id: { in: ids } } });
    });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarA();
    semilla = await sembrarEmpresaB(prisma);

    facturaCobrableB = NUMERO_BASE_B + 1;
    const cobrable = await crearPedidoFacturaB(facturaCobrableB, 'entregado', {
      estado: 'pendiente',
      saldo: '10000',
    });
    transferenciaB = (
      await prisma.pago.create({
        data: {
          empresaId: semilla.empresaId,
          facturaId: cobrable,
          monto: '2000',
          medio: 'transferencia',
          recibidoPorId: semilla.usuarios.distribuidor.id,
        },
      })
    ).id;
    const pagada = await crearPedidoFacturaB(NUMERO_BASE_B + 2, 'entregado', {
      estado: 'pagada',
      saldo: '0',
    });
    await prisma.pago.create({
      data: {
        empresaId: semilla.empresaId,
        facturaId: pagada,
        monto: '10000',
        medio: 'efectivo',
        recibidoPorId: semilla.usuarios.distribuidor.id,
        confirmado: true,
        confirmadoPorId: semilla.usuarios.distribuidor.id,
      },
    });
    const anulada = await crearPedidoFacturaB(NUMERO_BASE_B + 3, 'cancelado', {
      estado: 'anulada',
      saldo: '10000',
    });
    const pagoAnulado = await prisma.pago.create({
      data: {
        empresaId: semilla.empresaId,
        facturaId: anulada,
        monto: '3000',
        medio: 'efectivo',
        recibidoPorId: semilla.usuarios.distribuidor.id,
      },
    });
    const excepcion = await prisma.excepcionPago.create({
      data: {
        empresaId: semilla.empresaId,
        pagoId: pagoAnulado.id,
        facturaId: anulada,
        custodia: 'persona',
        custodioId: semilla.usuarios.distribuidor.id,
        abiertaEn: new Date(),
        abiertaPorId: semilla.usuarios.encargada.id,
      },
    });
    await prisma.excepcionPagoEvento.create({
      data: {
        empresaId: semilla.empresaId,
        excepcionId: excepcion.id,
        tipo: 'abierta',
        registradoPorId: semilla.usuarios.encargada.id,
        custodiaResultante: 'persona',
        custodioResultanteId: semilla.usuarios.distribuidor.id,
        fechaHecho: new Date(),
      },
    });
    excepcionB = excepcion.id;

    encargadaA = (
      await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial(TELEFONOS_A.encargada),
      })
    ).id;
    excepcionA = await crearExcepcionA();

    for (const rol of Object.keys(TELEFONOS_A) as Rol[]) {
      const respuesta = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .send({ telefono: TELEFONOS_A[rol], contrasena: CONTRASENA_A })
        .expect(200);
      tokens[rol] = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
    }
    huellaInicial = await huellaB();
  });

  afterAll(async function () {
    await limpiarA();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('rutas de 9c con credenciales de A', function () {
    afterEach(async function () {
      expect(await huellaB()).toEqual(huellaInicial);
    });

    it('cubre exactamente las rutas que el inventario de rutas asigna a este archivo', function () {
      const asignadas = Object.entries(INVENTARIO_RUTAS)
        .filter(function ([, estado]) {
          return 'caso' in estado && estado.caso === ARCHIVO_CASOS;
        })
        .map(function ([ruta]) {
          return ruta;
        })
        .sort();

      expect(Object.keys(CASOS).sort()).toEqual(asignadas);
    });

    it.each(Object.keys(CASOS))('%s no lee ni modifica datos de B', async function (ruta) {
      await CASOS[ruta]();
    });
  });

  describe('escrituras propias de B', function () {
    it('un distribuidor de B registra el pago de su factura en su empresa, sin error interno', async function () {
      const respuesta = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', HOST_EMPRESA_B)
        .send({
          telefono: semilla.usuarios.distribuidor.telefono,
          contrasena: CONTRASENA_EMPRESA_B,
        })
        .expect(200);
      const token = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
      const clave = randomUUID();

      const pago = await request(app.getHttpServer())
        .post(`/api/finanzas/facturas/${facturaCobrableB}/pagos`)
        .set('Authorization', `Bearer ${token}`)
        .set('Host', hostDeToken(token))
        .send({ monto: 1000, medio: 'efectivo', claveIdempotencia: clave });

      expect(pago.status).toBe(201);
      expect(
        await prisma.pago.findUniqueOrThrow({
          where: { claveIdempotencia: clave },
          select: { empresaId: true, factura: { select: { numero: true, empresaId: true } } },
        }),
      ).toEqual({
        empresaId: semilla.empresaId,
        factura: { numero: facturaCobrableB, empresaId: semilla.empresaId },
      });
    });
  });
});
