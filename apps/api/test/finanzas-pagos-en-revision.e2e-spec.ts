import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { EstadoFactura, MedioPago, RespuestaInicioSesion, Rol } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { cargarExcepcionesHistoricas, limpiarExcepciones } from './excepciones-prueba';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-revision-1';
const PREFIJO_TELEFONO = '3990027';
const RUTAS_RETIRADAS = [
  ['/api/finanzas/cobros/transferencias-en-revision', 404],
  ['/api/finanzas/cuadres/efectivo-en-revision', 400],
] as const;

interface DatosPago {
  medio?: MedioPago;
  estadoFactura?: EstadoFactura;
  confirmado?: boolean;
  cuadreId?: number | null;
  monto?: string | number;
  fecha?: Date;
  recibidoPorId?: number;
}

describe('Pagos de facturas anuladas fuera de las bandejas normales (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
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

  it.each(RUTAS_RETIRADAS)(
    'la bandeja retirada %s ya no existe: responde %i sin datos',
    async function (ruta, estado) {
      await crearPago({ medio: 'transferencia', monto: '76543.21' });
      await crearPago({ medio: 'efectivo', monto: '76543.21' });
      await cargarExcepcionesHistoricas(prisma);

      for (const token of [tokenDueno, tokenEncargada]) {
        const respuesta = await consultar(ruta, token).expect(estado);
        expect(respuesta.text).not.toContain('76543');
        expect(respuesta.body).not.toHaveProperty('pagos');
      }
    },
  );

  describe('separación de bandejas', function () {
    it('las transferencias anuladas, pendientes o confirmadas, salen de la bandeja normal de transferencias pendientes', async function () {
      await crearPago({ medio: 'transferencia' });
      const vigente = await crearPago({ medio: 'transferencia', estadoFactura: 'pendiente' });
      await crearPago({ medio: 'transferencia', confirmado: true });

      const normal = (
        (await consultar('/api/finanzas/cobros/transferencias-pendientes').expect(200)).body as {
          transferencias: { id: number }[];
        }
      ).transferencias.map(function (pago) {
        return pago.id;
      });

      expect(normal).toEqual([vigente.id]);
    });

    it('el efectivo anulado, con o sin cuadre, no aparece en el efectivo pendiente', async function () {
      const cuadre = await prisma.cuadreEfectivo.create({
        data: {
          distribuidorId: repartidor.id,
          recibidoPorId: idEncargada,
          montoEsperado: 0,
          montoEntregado: 0,
          diferencia: 0,
        },
      });
      await crearPago({ medio: 'efectivo' });
      const vigente = await crearPago({ medio: 'efectivo', estadoFactura: 'pendiente' });
      await crearPago({ medio: 'efectivo', confirmado: true });
      await crearPago({ medio: 'efectivo', cuadreId: cuadre.id });

      const normal = (
        (await consultar('/api/finanzas/cuadres/efectivo-pendiente').expect(200)).body as {
          repartidores: { repartidor: { id: number }; pagos: { id: number }[] }[];
        }
      ).repartidores.flatMap(function (grupo) {
        return grupo.pagos.map(function (pago) {
          return pago.id;
        });
      });

      expect(normal).toEqual([vigente.id]);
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
    });
  });
});
