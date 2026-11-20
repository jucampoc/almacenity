import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoFactura,
  MedioPago,
  PagoEnRevision,
  PagosEnRevision,
  Permiso,
  RespuestaInicioSesion,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { cargarExcepcionesHistoricas, limpiarExcepciones } from './excepciones-prueba';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-revision-1';
const PREFIJO_TELEFONO = '3990027';
const RUTA_TRANSFERENCIAS = '/api/finanzas/cobros/transferencias-en-revision';
const RUTA_EFECTIVO = '/api/finanzas/cuadres/efectivo-en-revision';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MOTIVO = 'Factura anulada; requiere revisión manual';

interface DatosPago {
  medio?: MedioPago;
  estadoFactura?: EstadoFactura;
  confirmado?: boolean;
  cuadreId?: number | null;
  monto?: string | number;
  fecha?: Date;
  recibidoPorId?: number;
}

describe('Pagos de facturas anuladas en revisión (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let repartidor: { id: number; nombre: string; telefono: string };
  let cliente: { id: number; nombre: string; telefono: string; direccion: string };
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(ruta: string, token = tokenEncargada) {
    return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
  }

  async function pagos(ruta: string, token = tokenEncargada) {
    await cargarExcepcionesHistoricas(prisma);
    return ((await consultar(ruta, token).expect(200)).body as PagosEnRevision).pagos;
  }

  function ids(lista: PagoEnRevision[]) {
    return lista.map(function (pago) {
      return pago.id;
    });
  }

  async function crearUsuario(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Revisión e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, nombre: usuario.nombre, telefono };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearPago(datos: DatosPago = {}) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: cliente.id,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: repartidor.id,
        total: 50000,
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
        total: 50000,
        saldo: 50000,
        estado: datos.estadoFactura ?? 'anulada',
      },
    });
    const confirmado = datos.confirmado ?? false;
    const pago = await prisma.pago.create({
      data: {
        facturaId: factura.id,
        monto: datos.monto ?? 10000,
        medio: datos.medio ?? 'transferencia',
        recibidoPorId: datos.recibidoPorId ?? repartidor.id,
        confirmado,
        confirmadoPorId: confirmado ? idEncargada : null,
        cuadreId: datos.cuadreId ?? null,
        fecha: datos.fecha,
      },
    });
    return {
      id: pago.id,
      facturaId: factura.id,
      facturaNumero: factura.numero,
      pedidoNumero: pedido.numero,
    };
  }

  async function limpiar() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    const idsPedidos = [...pedidos];
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: idsPedidos } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { distribuidor: usuario } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: idsPedidos } } });
    await prisma.pedido.deleteMany({ where: { id: { in: idsPedidos } } });
    pedidos.clear();
    await prisma.cliente.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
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
  });

  beforeEach(async function () {
    repartidor = await crearUsuario('100', 'distribuidor');
    const creado = await prisma.cliente.create({
      data: {
        nombre: 'Cliente revisión',
        telefono: `${PREFIJO_TELEFONO}900`,
        direccion: 'Carrera Reservada 12 # 3-45',
      },
    });
    cliente = {
      id: creado.id,
      nombre: creado.nombre,
      telefono: creado.telefono,
      direccion: creado.direccion,
    };
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it.each([RUTA_TRANSFERENCIAS, RUTA_EFECTIVO])(
      '%s: dueño, encargada y desarrollador acceden',
      async function (ruta) {
        const desarrollador = await crearUsuario('001', 'desarrollador');
        const token = await entrar(desarrollador.telefono, CONTRASENA_PRUEBA);

        await consultar(ruta, tokenDueno).expect(200);
        await consultar(ruta, tokenEncargada).expect(200);
        await consultar(ruta, token).expect(200);
      },
    );

    it.each([
      [RUTA_TRANSFERENCIAS, 'distribuidor'],
      [RUTA_TRANSFERENCIAS, 'empacador'],
      [RUTA_TRANSFERENCIAS, 'cliente'],
      [RUTA_EFECTIVO, 'distribuidor'],
      [RUTA_EFECTIVO, 'empacador'],
      [RUTA_EFECTIVO, 'cliente'],
    ] as const)('%s: el %s recibe 403 sin datos', async function (ruta, rol) {
      const tokens = {
        distribuidor: tokenDistribuidor,
        empacador: tokenEmpacador,
        cliente: tokenCliente,
      };
      await crearPago({
        medio: ruta === RUTA_EFECTIVO ? 'efectivo' : 'transferencia',
        monto: '76543.21',
      });

      const respuesta = await consultar(ruta, tokens[rol]).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('76543');
    });

    it.each([RUTA_TRANSFERENCIAS, RUTA_EFECTIVO])(
      '%s: sin sesión responde 401',
      async function (ruta) {
        await request(app.getHttpServer()).get(ruta).expect(401);
      },
    );

    it('cada consulta exige su propio permiso', async function () {
      const soloConfirma = await crearUsuario('002', 'empacador');
      const soloCuadra = await crearUsuario('003', 'empacador');
      await ajustarPermiso(soloConfirma.id, 'pagos.confirmar', 'concedido');
      await ajustarPermiso(soloCuadra.id, 'cuadres.registrar', 'concedido');
      const tokenConfirma = await entrar(soloConfirma.telefono, CONTRASENA_PRUEBA);
      const tokenCuadra = await entrar(soloCuadra.telefono, CONTRASENA_PRUEBA);

      await consultar(RUTA_TRANSFERENCIAS, tokenConfirma).expect(200);
      await consultar(RUTA_EFECTIVO, tokenConfirma).expect(403);
      await consultar(RUTA_EFECTIVO, tokenCuadra).expect(200);
      await consultar(RUTA_TRANSFERENCIAS, tokenCuadra).expect(403);
    });
  });

  describe('contenido y privacidad', function () {
    it.each([
      [RUTA_TRANSFERENCIAS, 'transferencia'],
      [RUTA_EFECTIVO, 'efectivo'],
    ] as const)(
      '%s devuelve solo los datos para identificar el pago y el motivo',
      async function (ruta, medio) {
        const fecha = new Date('2026-11-16T15:00:00.000Z');
        const pago = await crearPago({ medio, monto: '12345.67', fecha });
        await cargarExcepcionesHistoricas(prisma);

        const respuesta = await consultar(ruta).expect(200);

        expect(respuesta.body).toEqual({
          pagos: [
            {
              id: pago.id,
              monto: 12345.67,
              fecha: fecha.toISOString(),
              factura: { numero: pago.facturaNumero },
              pedido: { numero: pago.pedidoNumero },
              cliente: { nombre: cliente.nombre },
              recibidoPor: { id: repartidor.id, nombre: repartidor.nombre },
              motivo: MOTIVO,
            },
          ],
        });
        expect(respuesta.text).not.toContain(cliente.telefono);
        expect(respuesta.text).not.toContain(cliente.direccion);
        expect(respuesta.text).not.toContain(repartidor.telefono);
        expect(clavesConCosto(respuesta.body)).toEqual([]);
        expect(
          buscarClaves(
            respuesta.body,
            /telefono|direccion|correo|saldo|total|medio|confirmad|cuadre|origen|clave|estado/i,
          ),
        ).toEqual([]);
      },
    );
  });

  describe('separación de bandejas', function () {
    it('las transferencias anuladas, pendientes o confirmadas, van a revisión y salen de la bandeja normal', async function () {
      const anulada = await crearPago({ medio: 'transferencia' });
      const vigente = await crearPago({ medio: 'transferencia', estadoFactura: 'pendiente' });
      const anuladaConfirmada = await crearPago({ medio: 'transferencia', confirmado: true });
      const efectivoAnulado = await crearPago({ medio: 'efectivo' });

      const revision = ids(await pagos(RUTA_TRANSFERENCIAS));
      const normal = (
        (await consultar('/api/finanzas/cobros/transferencias-pendientes').expect(200)).body as {
          transferencias: { id: number }[];
        }
      ).transferencias.map(function (pago) {
        return pago.id;
      });

      expect(revision).toEqual([anulada.id, anuladaConfirmada.id]);
      expect(normal).toEqual([vigente.id]);
      expect(revision).not.toContain(efectivoAnulado.id);
    });

    it('el efectivo anulado, con o sin cuadre, va a revisión y sale del efectivo pendiente', async function () {
      const cuadre = await prisma.cuadreEfectivo.create({
        data: {
          distribuidorId: repartidor.id,
          recibidoPorId: idEncargada,
          montoEsperado: 0,
          montoEntregado: 0,
          diferencia: 0,
        },
      });
      const anulado = await crearPago({ medio: 'efectivo' });
      const vigente = await crearPago({ medio: 'efectivo', estadoFactura: 'pendiente' });
      const anuladoConfirmado = await crearPago({ medio: 'efectivo', confirmado: true });
      const anuladoEnCuadre = await crearPago({ medio: 'efectivo', cuadreId: cuadre.id });
      const transferenciaAnulada = await crearPago({ medio: 'transferencia' });

      const revision = ids(await pagos(RUTA_EFECTIVO));
      const normal = (
        (await consultar('/api/finanzas/cuadres/efectivo-pendiente').expect(200)).body as {
          repartidores: { repartidor: { id: number }; pagos: { id: number }[] }[];
        }
      ).repartidores.flatMap(function (grupo) {
        return grupo.pagos.map(function (pago) {
          return pago.id;
        });
      });

      expect(revision).toEqual([anulado.id, anuladoConfirmado.id, anuladoEnCuadre.id]);
      expect(normal).toEqual([vigente.id]);
      expect(revision).not.toContain(transferenciaAnulada.id);
    });

    it('confirmar directamente una transferencia anulada sigue respondiendo 409 sin cambios', async function () {
      const anulada = await crearPago({ medio: 'transferencia' });
      const antes = await Promise.all([
        prisma.pago.findUniqueOrThrow({ where: { id: anulada.id } }),
        prisma.factura.findUniqueOrThrow({ where: { id: anulada.facturaId } }),
      ]);

      const respuesta = await request(app.getHttpServer())
        .post(`/api/finanzas/pagos/${anulada.id}/confirmar`)
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .expect(409);

      expect((respuesta.body as { message: string }).message).toBe(
        'La factura de esta transferencia está anulada',
      );
      expect(
        await Promise.all([
          prisma.pago.findUniqueOrThrow({ where: { id: anulada.id } }),
          prisma.factura.findUniqueOrThrow({ where: { id: anulada.facturaId } }),
        ]),
      ).toEqual(antes);
      expect(ids(await pagos(RUTA_TRANSFERENCIAS))).toEqual([anulada.id]);
    });
  });

  describe('orden y solo lectura', function () {
    it('ordena por fecha ascendente con id como desempate', async function () {
      const tarde = await crearPago({ fecha: new Date('2026-11-15T10:00:00.000Z') });
      const empateA = await crearPago({ fecha: new Date('2026-11-12T10:00:00.000Z') });
      const empateB = await crearPago({ fecha: new Date('2026-11-12T10:00:00.000Z') });
      const temprano = await crearPago({ fecha: new Date('2026-11-10T10:00:00.000Z') });

      expect(ids(await pagos(RUTA_TRANSFERENCIAS))).toEqual([
        temprano.id,
        empateA.id,
        empateB.id,
        tarde.id,
      ]);
    });

    it('sin excepciones devuelve listas vacías', async function () {
      await crearPago({ estadoFactura: 'pendiente' });
      await crearPago({ medio: 'efectivo', estadoFactura: 'pendiente' });

      expect(await pagos(RUTA_TRANSFERENCIAS)).toEqual([]);
      expect(await pagos(RUTA_EFECTIVO)).toEqual([]);
    });

    it('consultar no modifica pagos ni facturas anuladas', async function () {
      const transferencia = await crearPago();
      const efectivo = await crearPago({ medio: 'efectivo' });
      const facturas = [transferencia.facturaId, efectivo.facturaId];
      function leer() {
        return Promise.all([
          prisma.pago.findMany({ where: { facturaId: { in: facturas } }, orderBy: { id: 'asc' } }),
          prisma.factura.findMany({ where: { id: { in: facturas } }, orderBy: { id: 'asc' } }),
          prisma.cuadreEfectivo.count(),
        ]);
      }
      const antes = await leer();

      await pagos(RUTA_TRANSFERENCIAS);
      await pagos(RUTA_EFECTIVO, tokenDueno);

      expect(await leer()).toEqual(antes);
    });
  });
});
