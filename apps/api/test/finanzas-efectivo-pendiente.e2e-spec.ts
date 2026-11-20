import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EfectivoPendiente,
  MedioPago,
  Permiso,
  RespuestaInicioSesion,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { limpiarExcepciones } from './excepciones-prueba';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-efectivo-1';
const PREFIJO_TELEFONO = '3990022';
const RUTA = '/api/finanzas/cuadres/efectivo-pendiente';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

interface DatosPago {
  repartidorId: number;
  monto?: string | number;
  medio?: MedioPago;
  confirmado?: boolean;
  fecha?: Date;
  cuadreId?: number | null;
}

describe('Efectivo pendiente de cuadre (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  const pedidos = new Set<number>();
  const cuadres = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(token = tokenEncargada) {
    return request(app.getHttpServer()).get(RUTA).set('Authorization', `Bearer ${token}`);
  }

  async function efectivo(token = tokenEncargada) {
    return (await consultar(token).expect(200)).body as EfectivoPendiente;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Efectivo e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      telefono,
      token: await entrar(telefono, CONTRASENA_PRUEBA),
    };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearPago(datos: DatosPago) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: datos.repartidorId,
        total: 100000,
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
        total: 100000,
        saldo: 100000,
      },
    });
    const confirmado = datos.confirmado ?? false;
    const pago = await prisma.pago.create({
      data: {
        facturaId: factura.id,
        monto: datos.monto ?? 10000,
        medio: datos.medio ?? 'efectivo',
        recibidoPorId: datos.repartidorId,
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

  async function crearCuadre(repartidorId: number) {
    const cuadre = await prisma.cuadreEfectivo.create({
      data: {
        distribuidorId: repartidorId,
        recibidoPorId: idEncargada,
        montoEsperado: 0,
        montoEntregado: 0,
        diferencia: 0,
      },
    });
    cuadres.add(cuadre.id);
    return cuadre.id;
  }

  function grupoDe(resultado: EfectivoPendiente, repartidorId: number) {
    return resultado.repartidores.find(function (grupo) {
      return grupo.repartidor.id === repartidorId;
    });
  }

  function idsPagos(resultado: EfectivoPendiente, repartidorId: number) {
    return (grupoDe(resultado, repartidorId)?.pagos ?? []).map(function (pago) {
      return pago.id;
    });
  }

  async function limpiar() {
    const ids = [...pedidos];
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { id: { in: [...cuadres] } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    cuadres.clear();
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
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
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño, la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await efectivo(tokenDueno);
      await efectivo(tokenEncargada);
      await efectivo(desarrollador.token);
    });

    it.each([
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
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
    ])('el %s sin cuadres.registrar recibe 403 sin datos', async function (_rol, token) {
      const repartidor = await crearUsuarioPrueba('010', 'distribuidor');
      await crearPago({ repartidorId: repartidor.id, monto: '76543.21' });

      const respuesta = await consultar(token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('76543');
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('quitar cuadres.registrar retira el acceso y concederlo lo da, con el mismo token', async function () {
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      const distribuidor = await crearUsuarioPrueba('003', 'distribuidor');
      await consultar(encargada.token).expect(200);
      await consultar(distribuidor.token).expect(403);

      await ajustarPermiso(encargada.id, 'cuadres.registrar', 'quitado');
      await ajustarPermiso(distribuidor.id, 'cuadres.registrar', 'concedido');

      await consultar(encargada.token).expect(403);
      await consultar(distribuidor.token).expect(200);
    });
  });

  describe('agrupación y suma exacta', function () {
    it('agrupa por quien recibió el pago con monto esperado exacto y cantidad', async function () {
      const ana = await crearUsuarioPrueba('020', 'distribuidor');
      const beto = await crearUsuarioPrueba('021', 'distribuidor');
      const a1 = await crearPago({ repartidorId: ana.id, monto: '0.1' });
      const a2 = await crearPago({ repartidorId: ana.id, monto: '0.2' });
      const a3 = await crearPago({ repartidorId: ana.id, monto: '12345.67' });
      const b1 = await crearPago({ repartidorId: beto.id, monto: '50000' });

      const resultado = await efectivo();

      expect(resultado.repartidores).toHaveLength(2);
      expect(grupoDe(resultado, ana.id)).toMatchObject({
        repartidor: { id: ana.id, nombre: ana.nombre },
        montoEsperado: 12345.97,
        cantidadPagos: 3,
      });
      expect(idsPagos(resultado, ana.id).sort()).toEqual([a1.id, a2.id, a3.id].sort());
      expect(grupoDe(resultado, beto.id)).toMatchObject({
        repartidor: { id: beto.id, nombre: beto.nombre },
        montoEsperado: 50000,
        cantidadPagos: 1,
      });
      expect(idsPagos(resultado, beto.id)).toEqual([b1.id]);
    });

    it('suma con decimales exactos, sin errores de coma flotante', async function () {
      const ana = await crearUsuarioPrueba('024', 'distribuidor');
      await crearPago({ repartidorId: ana.id, monto: '0.1' });
      await crearPago({ repartidorId: ana.id, monto: '0.2' });

      expect(grupoDe(await efectivo(), ana.id)?.montoEsperado).toBe(0.3);
    });

    it('agrupa por quien recibió aunque el pedido lo haya entregado otro repartidor', async function () {
      const ana = await crearUsuarioPrueba('022', 'distribuidor');
      const beto = await crearUsuarioPrueba('023', 'distribuidor');
      const pago = await crearPago({ repartidorId: ana.id });
      await prisma.pedido.updateMany({
        where: { numero: pago.pedidoNumero },
        data: { distribuidorId: beto.id },
      });

      const resultado = await efectivo();

      expect(idsPagos(resultado, ana.id)).toEqual([pago.id]);
      expect(grupoDe(resultado, beto.id)).toBeUndefined();
    });

    it('sin efectivo pendiente devuelve una lista vacía', async function () {
      expect(await efectivo()).toEqual({ repartidores: [] });
    });
  });

  describe('exclusiones', function () {
    it('excluye el efectivo de facturas anuladas y no lo suma al monto esperado', async function () {
      const ana = await crearUsuarioPrueba('032', 'distribuidor');
      const vigente = await crearPago({ repartidorId: ana.id, monto: 1000 });
      const anulado = await crearPago({ repartidorId: ana.id, monto: 7000 });
      await prisma.factura.update({
        where: { id: anulado.facturaId },
        data: { estado: 'anulada' },
      });

      const resultado = await efectivo();

      expect(idsPagos(resultado, ana.id)).toEqual([vigente.id]);
      expect(grupoDe(resultado, ana.id)).toMatchObject({ montoEsperado: 1000, cantidadPagos: 1 });
    });

    it('un repartidor con solo efectivo de facturas anuladas no aparece', async function () {
      const solo = await crearUsuarioPrueba('033', 'distribuidor');
      const pago = await crearPago({ repartidorId: solo.id });
      await prisma.factura.update({ where: { id: pago.facturaId }, data: { estado: 'anulada' } });

      expect(grupoDe(await efectivo(), solo.id)).toBeUndefined();
    });

    it('excluye transferencias, pagos confirmados y pagos ya incluidos en un cuadre', async function () {
      const ana = await crearUsuarioPrueba('030', 'distribuidor');
      const solo = await crearUsuarioPrueba('031', 'distribuidor');
      const cuadreId = await crearCuadre(ana.id);
      const incluido = await crearPago({ repartidorId: ana.id, monto: 1000 });
      const transferencia = await crearPago({
        repartidorId: ana.id,
        medio: 'transferencia',
        monto: 2000,
      });
      const confirmadoEfectivo = await crearPago({
        repartidorId: ana.id,
        confirmado: true,
        monto: 4000,
      });
      const enCuadre = await crearPago({ repartidorId: ana.id, cuadreId, monto: 8000 });
      const transferenciaConfirmada = await crearPago({
        repartidorId: solo.id,
        medio: 'transferencia',
        confirmado: true,
      });

      const resultado = await efectivo();

      expect(idsPagos(resultado, ana.id)).toEqual([incluido.id]);
      expect(grupoDe(resultado, ana.id)).toMatchObject({ montoEsperado: 1000, cantidadPagos: 1 });
      expect(grupoDe(resultado, solo.id)).toBeUndefined();
      const todos = resultado.repartidores.flatMap(function (grupo) {
        return grupo.pagos.map(function (pago) {
          return pago.id;
        });
      });
      for (const excluido of [
        transferencia,
        confirmadoEfectivo,
        enCuadre,
        transferenciaConfirmada,
      ]) {
        expect(todos).not.toContain(excluido.id);
      }
    });
  });

  describe('privacidad', function () {
    it('devuelve solo repartidor, monto esperado, cantidad y los datos mínimos de cada pago', async function () {
      const ana = await crearUsuarioPrueba('040', 'distribuidor');
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const fecha = new Date('2026-11-15T14:20:00.000Z');
      const pago = await crearPago({ repartidorId: ana.id, monto: '15000.5', fecha });

      const respuesta = await consultar().expect(200);

      expect(respuesta.body).toEqual({
        repartidores: [
          {
            repartidor: { id: ana.id, nombre: ana.nombre },
            montoEsperado: 15000.5,
            cantidadPagos: 1,
            pagos: [
              {
                id: pago.id,
                monto: 15000.5,
                fecha: fecha.toISOString(),
                factura: { numero: pago.facturaNumero },
                pedido: { numero: pago.pedidoNumero },
                cliente: { nombre: cliente.nombre },
              },
            ],
          },
        ],
      });
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      expect(respuesta.text).not.toContain(ana.telefono);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /telefono|direccion|precio|saldo|total|medio|confirmad|cuadre|origen|clave|estado/i,
        ),
      ).toEqual([]);
    });
  });

  describe('orden', function () {
    it('ordena los pagos por fecha y id, y los repartidores por su pago pendiente más antiguo', async function () {
      const ana = await crearUsuarioPrueba('050', 'distribuidor');
      const beto = await crearUsuarioPrueba('051', 'distribuidor');
      const caro = await crearUsuarioPrueba('052', 'distribuidor');
      const anaTarde = await crearPago({
        repartidorId: ana.id,
        fecha: new Date('2026-11-14T10:00:00.000Z'),
      });
      const anaTemprano = await crearPago({
        repartidorId: ana.id,
        fecha: new Date('2026-11-12T10:00:00.000Z'),
      });
      const betoA = await crearPago({
        repartidorId: beto.id,
        fecha: new Date('2026-11-10T10:00:00.000Z'),
      });
      const betoB = await crearPago({
        repartidorId: beto.id,
        fecha: new Date('2026-11-10T10:00:00.000Z'),
      });
      const caroUnico = await crearPago({
        repartidorId: caro.id,
        fecha: new Date('2026-11-11T10:00:00.000Z'),
      });

      const resultado = await efectivo();

      expect(
        resultado.repartidores.map(function (grupo) {
          return grupo.repartidor.id;
        }),
      ).toEqual([beto.id, caro.id, ana.id]);
      expect(idsPagos(resultado, beto.id)).toEqual([betoA.id, betoB.id]);
      expect(idsPagos(resultado, ana.id)).toEqual([anaTemprano.id, anaTarde.id]);
      expect(idsPagos(resultado, caro.id)).toEqual([caroUnico.id]);
    });
  });

  describe('solo lectura', function () {
    it('consultar no modifica pagos, facturas ni cuadres', async function () {
      const ana = await crearUsuarioPrueba('060', 'distribuidor');
      const pagos = [
        await crearPago({ repartidorId: ana.id, monto: 1000 }),
        await crearPago({ repartidorId: ana.id, monto: 2000 }),
      ];
      const idsFacturas = pagos.map(function (pago) {
        return pago.facturaId;
      });
      function leer() {
        return Promise.all([
          prisma.pago.findMany({
            where: { facturaId: { in: idsFacturas } },
            orderBy: { id: 'asc' },
          }),
          prisma.factura.findMany({ where: { id: { in: idsFacturas } }, orderBy: { id: 'asc' } }),
          prisma.cuadreEfectivo.count(),
        ]);
      }
      const antes = await leer();

      await efectivo(tokenEncargada);
      await efectivo(tokenDueno);

      expect(await leer()).toEqual(antes);
    });
  });
});
