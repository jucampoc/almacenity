import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoFactura,
  MedioPago,
  Permiso,
  RespuestaConfirmarTransferencia,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { FinanzasRepository } from './../src/finanzas/finanzas.repository';
import { limpiarExcepciones } from './excepciones-prueba';
import { clavesConCosto } from './detector-claves';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-confirmar-1';
const PREFIJO_TELEFONO = '3990021';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_INEXISTENTE = 'El pago no existe';
const MENSAJE_SOLO_TRANSFERENCIAS =
  'Solo se confirman transferencias; el efectivo queda confirmado al registrarlo';
const MENSAJE_ANULADA = 'La factura de esta transferencia está anulada';
const MENSAJE_PAGADA = 'La factura de esta transferencia ya está pagada';

interface DatosFactura {
  saldo?: string | number;
  estado?: EstadoFactura;
}

interface DatosPago {
  monto?: string | number;
  medio?: MedioPago;
  confirmado?: boolean;
}

describe('Confirmación de transferencias (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idDueno: number;
  let idEncargada: number;
  let idDistribuidor: number;
  let idCliente: number;
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function confirmar(id: number | string, token = tokenEncargada) {
    return request(app.getHttpServer())
      .post(`/api/finanzas/pagos/${id}/confirmar`)
      .set('Authorization', `Bearer ${token}`);
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Confirmar e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearFactura(datos: DatosFactura = {}) {
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: idDistribuidor,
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
        saldo: datos.saldo ?? 100000,
        estado: datos.estado ?? 'pendiente',
      },
    });
  }

  function crearPago(facturaId: number, datos: DatosPago = {}) {
    const confirmado = datos.confirmado ?? false;
    return prisma.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId,
        monto: datos.monto ?? 30000,
        medio: datos.medio ?? 'transferencia',
        recibidoPorId: idDistribuidor,
        confirmado,
        confirmadoPorId: confirmado ? idDueno : null,
      },
    });
  }

  async function crearTransferencia(datosFactura: DatosFactura = {}, datosPago: DatosPago = {}) {
    const factura = await crearFactura(datosFactura);
    const pago = await crearPago(factura.id, datosPago);
    return { factura, pago };
  }

  function leerFactura(id: number) {
    return prisma.factura.findUniqueOrThrow({
      where: { id },
      select: { saldo: true, estado: true, actualizadoEn: true },
    });
  }

  function leerPago(id: number) {
    return prisma.pago.findUniqueOrThrow({
      where: { id },
      select: {
        confirmado: true,
        confirmadoPorId: true,
        monto: true,
        cuadreId: true,
        actualizadoEn: true,
      },
    });
  }

  async function estadoDe(facturaId: number, pagoId: number) {
    return { factura: await leerFactura(facturaId), pago: await leerPago(pagoId) };
  }

  async function limpiar() {
    const ids = [...pedidos];
    await limpiarExcepciones();
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  function demorarLecturaDelPago() {
    const repositorio = app.get(FinanzasRepository, { strict: false });
    const original = repositorio.buscarFacturaDePago.bind(repositorio);
    return jest
      .spyOn(repositorio, 'buscarFacturaDePago')
      .mockImplementation(async function (tx, pagoId) {
        const resultado = await original(tx, pagoId);
        await new Promise(function (resolver) {
          setTimeout(resolver, 150);
        });
        return resultado;
      });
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
    idDistribuidor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000003') })
    ).id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
  });

  afterEach(async function () {
    jest.restoreAllMocks();
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it.each([
      [
        'dueño',
        function () {
          return tokenDueno;
        },
        function () {
          return idDueno;
        },
      ],
      [
        'encargada',
        function () {
          return tokenEncargada;
        },
        function () {
          return idEncargada;
        },
      ],
    ])('el %s confirma y queda como quien confirmó', async function (_rol, token, id) {
      const { pago } = await crearTransferencia();

      await confirmar(pago.id, token()).expect(200);

      expect(await leerPago(pago.id)).toMatchObject({ confirmado: true, confirmadoPorId: id() });
    });

    it('el desarrollador recibe 403 sin cambios (D156)', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');
      const { factura, pago } = await crearTransferencia();
      const antes = await estadoDe(factura.id, pago.id);

      const respuesta = await confirmar(pago.id, desarrollador.token).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      expect(await estadoDe(factura.id, pago.id)).toEqual(antes);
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
    ])('el %s sin pagos.confirmar recibe 403 sin cambios', async function (_rol, token) {
      const { factura, pago } = await crearTransferencia();
      const antes = await estadoDe(factura.id, pago.id);

      const respuesta = await confirmar(pago.id, token()).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      expect(await estadoDe(factura.id, pago.id)).toEqual(antes);
    });

    it('sin sesión responde 401 sin cambios', async function () {
      const { factura, pago } = await crearTransferencia();
      const antes = await estadoDe(factura.id, pago.id);

      await request(app.getHttpServer())
        .post(`/api/finanzas/pagos/${pago.id}/confirmar`)
        .expect(401);

      expect(await estadoDe(factura.id, pago.id)).toEqual(antes);
    });

    it('quitar pagos.confirmar lo impide y concederlo lo permite, con el mismo token', async function () {
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      const distribuidor = await crearUsuarioPrueba('003', 'distribuidor');
      const primera = await crearTransferencia();
      const segunda = await crearTransferencia();
      await ajustarPermiso(encargada.id, 'pagos.confirmar', 'quitado');
      await ajustarPermiso(distribuidor.id, 'pagos.confirmar', 'concedido');

      await confirmar(primera.pago.id, encargada.token).expect(403);
      await confirmar(segunda.pago.id, distribuidor.token).expect(200);

      expect((await leerPago(primera.pago.id)).confirmado).toBe(false);
      expect((await leerPago(segunda.pago.id)).confirmadoPorId).toBe(distribuidor.id);
    });
  });

  describe('transferencia válida', function () {
    it('confirma, descuenta el monto exacto y deja la factura pendiente si queda saldo', async function () {
      const { factura, pago } = await crearTransferencia(
        { saldo: '80000.75' },
        { monto: '30000.25' },
      );

      const respuesta = await confirmar(pago.id).expect(200);

      expect(respuesta.body).toEqual({
        pago: { id: pago.id, monto: 30000.25, confirmado: true },
        factura: { numero: factura.numero, saldo: 50000.5, estado: 'pendiente' },
      });
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      const despues = await estadoDe(factura.id, pago.id);
      expect(despues.factura.saldo.toString()).toBe('50000.5');
      expect(despues.factura.estado).toBe('pendiente');
      expect(despues.pago).toMatchObject({
        confirmado: true,
        confirmadoPorId: idEncargada,
        cuadreId: null,
      });
      expect(despues.pago.monto.toString()).toBe('30000.25');
    });

    it('si cubre todo el saldo deja la factura pagada en 0', async function () {
      const { factura, pago } = await crearTransferencia({ saldo: 30000 }, { monto: 30000 });

      const respuesta = await confirmar(pago.id).expect(200);

      expect((respuesta.body as RespuestaConfirmarTransferencia).factura).toMatchObject({
        saldo: 0,
        estado: 'pagada',
      });
      const despues = await leerFactura(factura.id);
      expect(despues.saldo.toString()).toBe('0');
      expect(despues.estado).toBe('pagada');
    });

    it('solo afecta al pago confirmado y no a otros pagos de la factura', async function () {
      const factura = await crearFactura();
      const objetivo = await crearPago(factura.id, { monto: 10000 });
      const otraTransferencia = await crearPago(factura.id, { monto: 20000 });
      const efectivo = await crearPago(factura.id, { monto: 5000, medio: 'efectivo' });
      const antesOtros = [await leerPago(otraTransferencia.id), await leerPago(efectivo.id)];

      await confirmar(objetivo.id).expect(200);

      expect([await leerPago(otraTransferencia.id), await leerPago(efectivo.id)]).toEqual(
        antesOtros,
      );
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('90000');
    });
  });

  describe('reintento', function () {
    it('confirmar otra vez responde 200 con el mismo cuerpo sin volver a descontar', async function () {
      const { factura, pago } = await crearTransferencia({}, { monto: 30000 });
      const primera = await confirmar(pago.id).expect(200);
      const despuesPrimera = await estadoDe(factura.id, pago.id);

      const segunda = await confirmar(pago.id).expect(200);

      expect(segunda.body).toEqual(primera.body);
      expect(await estadoDe(factura.id, pago.id)).toEqual(despuesPrimera);
    });

    it('el reintento de otra persona no cambia quién confirmó', async function () {
      const { factura, pago } = await crearTransferencia();
      await confirmar(pago.id, tokenEncargada).expect(200);
      const despuesPrimera = await estadoDe(factura.id, pago.id);

      await confirmar(pago.id, tokenDueno).expect(200);

      expect(await estadoDe(factura.id, pago.id)).toEqual(despuesPrimera);
      expect(despuesPrimera.pago.confirmadoPorId).toBe(idEncargada);
    });

    it('el reintento de la transferencia que dejó la factura pagada sigue respondiendo 200', async function () {
      const { factura, pago } = await crearTransferencia({ saldo: 30000 }, { monto: 30000 });
      await confirmar(pago.id).expect(200);

      const reintento = await confirmar(pago.id).expect(200);

      expect((reintento.body as RespuestaConfirmarTransferencia).factura).toMatchObject({
        saldo: 0,
        estado: 'pagada',
      });
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('0');
    });
  });

  describe('efectivo', function () {
    it.each([
      ['pendiente', false],
      ['ya confirmado', true],
    ])('un pago en efectivo %s responde 409 sin cambios', async function (_caso, confirmado) {
      const { factura, pago } = await crearTransferencia({}, { medio: 'efectivo', confirmado });
      const antes = await estadoDe(factura.id, pago.id);

      const respuesta = await confirmar(pago.id).expect(409);

      expect(mensaje(respuesta)).toBe(MENSAJE_SOLO_TRANSFERENCIAS);
      expect(await estadoDe(factura.id, pago.id)).toEqual(antes);
    });
  });

  describe('estados inválidos', function () {
    it.each([
      ['anulada', { estado: 'anulada' as const }, MENSAJE_ANULADA],
      ['pagada', { estado: 'pagada' as const, saldo: 0 }, MENSAJE_PAGADA],
      ['con saldo 0 aún pendiente', { saldo: 0 }, MENSAJE_PAGADA],
    ])('una factura %s responde 409 sin cambios', async function (_caso, datos, esperado) {
      const { factura, pago } = await crearTransferencia(datos);
      const antes = await estadoDe(factura.id, pago.id);

      const respuesta = await confirmar(pago.id).expect(409);

      expect(mensaje(respuesta)).toBe(esperado);
      expect(await estadoDe(factura.id, pago.id)).toEqual(antes);
    });

    it.each([2147483647, 2147483648, 0])(
      'un pago inexistente (%s) responde 404',
      async function (id) {
        const respuesta = await confirmar(id).expect(404);

        expect(mensaje(respuesta)).toBe(MENSAJE_INEXISTENTE);
      },
    );

    it('un id no entero responde 400', async function () {
      await confirmar('abc').expect(400);
    });
  });

  describe('saldo insuficiente', function () {
    it('si un crédito posterior dejó el saldo por debajo del monto responde 409 sin cambios', async function () {
      const { factura, pago } = await crearTransferencia({ saldo: 50000 }, { monto: 30000 });
      await prisma.factura.update({ where: { id: factura.id }, data: { saldo: '20000.5' } });
      const antes = await estadoDe(factura.id, pago.id);

      const respuesta = await confirmar(pago.id).expect(409);

      expect(mensaje(respuesta)).toBe(
        'El saldo actual de la factura ($\u00a020.000,5) no alcanza para cubrir la transferencia de $\u00a030.000',
      );
      expect(await estadoDe(factura.id, pago.id)).toEqual(antes);
    });

    it('un saldo igual al monto alcanza', async function () {
      const { pago } = await crearTransferencia({ saldo: '30000.01' }, { monto: '30000.01' });

      await confirmar(pago.id).expect(200);
    });
  });

  describe('confirmaciones simultáneas', function () {
    it('varias confirmaciones de la misma transferencia descuentan una sola vez', async function () {
      const { factura, pago } = await crearTransferencia({}, { monto: 30000 });
      const espia = demorarLecturaDelPago();

      const respuestas = await Promise.all(
        Array.from({ length: 5 }, function () {
          return confirmar(pago.id);
        }),
      );

      expect(
        respuestas.map(function (respuesta) {
          return respuesta.status;
        }),
      ).toEqual([200, 200, 200, 200, 200]);
      expect(espia).toHaveBeenCalledTimes(5);
      const despues = await estadoDe(factura.id, pago.id);
      expect(despues.factura.saldo.toString()).toBe('70000');
      expect(despues.pago.confirmado).toBe(true);
      for (const respuesta of respuestas) {
        expect(respuesta.body).toEqual(respuestas[0].body);
      }
    });

    it('dos transferencias de la misma factura que juntas superan el saldo: solo se confirma una', async function () {
      const factura = await crearFactura({ saldo: 50000 });
      const primera = await crearPago(factura.id, { monto: 30000 });
      const segunda = await crearPago(factura.id, { monto: 30000 });
      demorarLecturaDelPago();

      const respuestas = await Promise.all([confirmar(primera.id), confirmar(segunda.id)]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 409]);
      expect((await leerFactura(factura.id)).saldo.toString()).toBe('20000');
      const confirmadas = [await leerPago(primera.id), await leerPago(segunda.id)].filter(
        function (pago) {
          return pago.confirmado;
        },
      );
      expect(confirmadas).toHaveLength(1);
    });

    it('dos transferencias que juntas pagan la factura la dejan pagada con saldo 0', async function () {
      const factura = await crearFactura({ saldo: 60000 });
      const primera = await crearPago(factura.id, { monto: 30000 });
      const segunda = await crearPago(factura.id, { monto: 30000 });
      demorarLecturaDelPago();

      const respuestas = await Promise.all([confirmar(primera.id), confirmar(segunda.id)]);

      expect(
        respuestas.map(function (respuesta) {
          return respuesta.status;
        }),
      ).toEqual([200, 200]);
      const despues = await leerFactura(factura.id);
      expect(despues.saldo.toString()).toBe('0');
      expect(despues.estado).toBe('pagada');
    });
  });
});
