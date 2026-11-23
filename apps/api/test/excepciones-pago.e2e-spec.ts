import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type {
  DetalleCuadre,
  DetalleExcepcionPago,
  DetalleFacturaInterna,
  FacturaAnulada,
  PaginaExcepcionesPago,
  PagosEnRevision,
  Permiso,
  RespuestaInicioSesion,
  RespuestaRegistrarPago,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { FacturasRepository } from './../src/ventas/facturas/facturas.repository';
import { buscarClaves, clavesConCosto } from './detector-claves';
import { cargarExcepcionesHistoricas, limpiarExcepciones } from './excepciones-prueba';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-excepciones-1';
const PREFIJO_TELEFONO = '3990031';
const RUTA = '/api/finanzas/excepciones-pago';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const NOTA = 'Revisado con el cliente';

interface Cuenta {
  id: number;
  token: string;
}

interface PeticionAccion extends PromiseLike<request.Response> {
  expect(estado: number): Promise<request.Response>;
}

interface Creada {
  id: number;
  numero: number;
  pedidoId: number;
}

describe('Excepciones de pagos de facturas anuladas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let dueno: Cuenta;
  let encargada: Cuenta;
  let empacador: Cuenta;
  let distribuidor: Cuenta;
  let cliente: Cuenta;
  let desarrollador: Cuenta;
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

  async function cuentaSemilla(telefono: string): Promise<Cuenta> {
    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { telefono } });
    return { id: usuario.id, token: await entrar(telefono) };
  }

  async function crearUsuario(sufijo: string, rol: Rol): Promise<Cuenta> {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Excepciones e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: dueno.id },
    });
  }

  function como(cuenta: Cuenta, metodo: 'get' | 'post', ruta: string) {
    return request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${cuenta.token}`);
  }

  async function crearFactura(total: number | string = 100000): Promise<Creada> {
    const pedido = await prisma.pedido.create({
      data: { clienteId: idCliente, creadoPorId: encargada.id, estado: 'facturado', total },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    const factura = await prisma.factura.create({
      data: {
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total,
        saldo: total,
      },
    });
    return { id: factura.id, numero: factura.numero, pedidoId: pedido.id };
  }

  async function cobrar(
    factura: Creada,
    medio: 'efectivo' | 'transferencia',
    monto: number,
    cuenta: Cuenta = encargada,
  ): Promise<number> {
    const respuesta = await como(cuenta, 'post', `/api/finanzas/facturas/${factura.numero}/pagos`)
      .send({ monto, medio, claveIdempotencia: randomUUID() })
      .expect(201);
    return (respuesta.body as RespuestaRegistrarPago).pago.id;
  }

  async function confirmar(pagoId: number) {
    await como(encargada, 'post', `/api/finanzas/pagos/${pagoId}/confirmar`).expect(200);
  }

  async function cuadreHistorico(pagoId: number, responsable: Cuenta, receptor: Cuenta) {
    const pago = await prisma.pago.findUniqueOrThrow({ where: { id: pagoId } });
    const cuadre = await prisma.cuadreEfectivo.create({
      data: {
        distribuidorId: responsable.id,
        recibidoPorId: receptor.id,
        montoEsperado: pago.monto,
        montoEntregado: pago.monto,
        diferencia: 0,
      },
    });
    cuadres.add(cuadre.id);
    await prisma.pago.update({
      where: { id: pagoId },
      data: { confirmado: true, confirmadoPorId: receptor.id, cuadreId: cuadre.id },
    });
    return cuadre.id;
  }

  function anular(factura: Creada, cuenta: Cuenta = encargada) {
    return como(cuenta, 'post', `/api/ventas/facturas/${factura.numero}/anular`).send({
      motivo: 'Cliente desistió',
    });
  }

  async function anularConPagos(factura: Creada, cuenta: Cuenta = encargada) {
    const repositorio = app.get(FacturasRepository, { strict: false });
    const fecha = new Date();
    await prisma.$transaction(async function (tx) {
      await tx.pedido.update({
        where: { id: factura.pedidoId },
        data: {
          estado: 'cancelado',
          motivoCancelacion: 'Cliente desistió',
          canceladoPorId: cuenta.id,
          fechaCancelacion: fecha,
        },
      });
      await tx.factura.update({ where: { id: factura.id }, data: { estado: 'anulada' } });
      await repositorio.abrirExcepciones(tx, factura.id, cuenta.id, fecha);
    });
    return prisma.excepcionPago.count({ where: { facturaId: factura.id, estado: 'abierta' } });
  }

  function excepcionDe(pagoId: number) {
    return prisma.excepcionPago.findUniqueOrThrow({ where: { pagoId } });
  }

  function detalle(id: number, cuenta: Cuenta = encargada) {
    return como(cuenta, 'get', `${RUTA}/${id}`);
  }

  function accion(
    id: number,
    cuerpo: Record<string, unknown>,
    cuenta: Cuenta = encargada,
  ): PeticionAccion {
    const preparada = (async function () {
      const version =
        cuerpo.versionEsperada ??
        (await prisma.excepcionPago.findUniqueOrThrow({ where: { id } })).version;
      return {
        prueba: como(cuenta, 'post', `${RUTA}/${id}/acciones`).send({
          nota: NOTA,
          fechaHecho: new Date().toISOString(),
          claveIdempotencia: randomUUID(),
          ...cuerpo,
          versionEsperada: version,
        }),
      };
    })();
    const respuesta = preparada.then(function (lista) {
      return lista.prueba;
    });
    return {
      expect: function (estado: number) {
        return preparada.then(function (lista) {
          return lista.prueba.expect(estado);
        });
      },
      then: function (alResolver, alRechazar) {
        return respuesta.then(alResolver, alRechazar);
      },
    };
  }

  async function foto(facturaId: number) {
    const factura = await prisma.factura.findUniqueOrThrow({
      where: { id: facturaId },
      select: { saldo: true, estado: true },
    });
    const pagos = await prisma.pago.findMany({
      where: { facturaId },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        monto: true,
        medio: true,
        confirmado: true,
        confirmadoPorId: true,
        cuadreId: true,
        recibidoPorId: true,
      },
    });
    const cuadresLigados = await prisma.cuadreEfectivo.findMany({
      where: { id: { in: [...cuadres] } },
      orderBy: { id: 'asc' },
      select: { id: true, montoEsperado: true, montoEntregado: true, diferencia: true },
    });
    return { factura, pagos, cuadres: cuadresLigados };
  }

  async function limpiar() {
    await limpiarExcepciones(prisma);
    const ids = [...pedidos];
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.cuadreEfectivo.deleteMany({ where: { id: { in: [...cuadres] } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    cuadres.clear();
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.usuarioPermiso.deleteMany({ where: { usuario } });
    await prisma.usuarioPermiso.deleteMany({
      where: {
        usuarioId: { in: [encargada?.id ?? 0, empacador?.id ?? 0] },
        permiso: { in: ['pagos.resolver_anulados', 'cuadres.registrar'] },
      },
    });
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
    dueno = await cuentaSemilla(process.env.SEMILLA_DUENO_TELEFONO as string);
    encargada = await cuentaSemilla('3000000001');
    empacador = await cuentaSemilla('3000000002');
    distribuidor = await cuentaSemilla('3000000003');
    cliente = await cuentaSemilla('3000000004');
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    await limpiar();
  });

  beforeEach(async function () {
    desarrollador = await crearUsuario('900', 'desarrollador');
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('apertura al anular', function () {
    it('abre una excepción por pago de una factura anulada antes de la regla actual, con la custodia de cada caso, sin tocar pagos, saldo ni cuadres', async function () {
      const factura = await crearFactura();
      const pendiente = await cobrar(factura, 'transferencia', 10000);
      const confirmada = await cobrar(factura, 'transferencia', 20000, dueno);
      await confirmar(confirmada);
      const cuadrado = await cobrar(factura, 'efectivo', 5000, dueno);
      await cuadreHistorico(cuadrado, dueno, encargada);
      const efectivo = await cobrar(factura, 'efectivo', 3000);
      const antes = await foto(factura.id);

      const abiertas = await anularConPagos(factura, dueno);

      expect(abiertas).toBe(4);
      const reintento = await anular(factura, dueno).expect(200);
      expect(reintento.body as FacturaAnulada).toMatchObject({
        estado: 'anulada',
        excepcionesAbiertas: 4,
      });
      const despues = await foto(factura.id);
      expect(despues.pagos).toEqual(antes.pagos);
      expect(despues.factura.saldo).toEqual(antes.factura.saldo);
      expect(despues.cuadres).toEqual(antes.cuadres);
      const esperadas: [number, string, number | null][] = [
        [pendiente, 'sin_verificar', null],
        [confirmada, 'banco', null],
        [cuadrado, 'persona', encargada.id],
        [efectivo, 'persona', encargada.id],
      ];
      for (const [pagoId, custodia, custodioId] of esperadas) {
        const excepcion = await excepcionDe(pagoId);
        expect(excepcion).toMatchObject({
          estado: 'abierta',
          custodia,
          custodioId,
          version: 1,
          abiertaPorId: dueno.id,
          cargaInicial: false,
          facturaId: factura.id,
        });
        const eventos = await prisma.excepcionPagoEvento.findMany({
          where: { excepcionId: excepcion.id },
        });
        expect(eventos).toHaveLength(1);
        expect(eventos[0]).toMatchObject({
          tipo: 'abierta',
          registradoPorId: dueno.id,
          custodiaResultante: custodia,
          custodioResultanteId: custodioId,
          nota: null,
        });
      }
    });

    it('un reintento de la anulación no duplica excepciones y una factura sin pagos abre cero', async function () {
      const conPago = await crearFactura();
      await cobrar(conPago, 'efectivo', 1000);
      const sinPagos = await crearFactura();

      await anularConPagos(conPago);
      const reintento = await anular(conPago).expect(200);
      const vacia = await anular(sinPagos).expect(200);

      expect((reintento.body as FacturaAnulada).excepcionesAbiertas).toBe(1);
      expect((vacia.body as FacturaAnulada).excepcionesAbiertas).toBe(0);
      expect(await prisma.excepcionPago.count({ where: { facturaId: conPago.id } })).toBe(1);
    });

    it('el detalle de la factura y el del cuadre muestran el pago con su excepción', async function () {
      const factura = await crearFactura();
      const pago = await cobrar(factura, 'efectivo', 4000, dueno);
      const cuadre = await cuadreHistorico(pago, dueno, encargada);
      await anularConPagos(factura);
      const excepcion = await excepcionDe(pago);

      const delaFactura = (
        await como(dueno, 'get', `/api/ventas/facturas/${factura.numero}`).expect(200)
      ).body as DetalleFacturaInterna;
      const delCuadre = (await como(dueno, 'get', `/api/finanzas/cuadres/${cuadre}`).expect(200))
        .body as DetalleCuadre;

      const resumen = { id: excepcion.id, estado: 'abierta', custodia: 'persona', resultado: null };
      expect(delaFactura.pagos).toEqual([
        {
          id: pago,
          monto: 4000,
          medio: 'efectivo',
          fecha: expect.any(String) as string,
          recibidoPor: { id: dueno.id, nombre: expect.any(String) as string },
          estado: 'cuadrado',
          excepcion: resumen,
        },
      ]);
      expect(delCuadre.pagos[0].excepcion).toEqual(resumen);
    });
  });

  describe('listado y detalle', function () {
    it('lista con filtros y paginación, y el detalle trae eventos, personas y acciones calculadas', async function () {
      const factura = await crearFactura();
      const transferencia = await cobrar(factura, 'transferencia', 7000);
      const efectivo = await cobrar(factura, 'efectivo', 3000);
      await anularConPagos(factura);
      const deTransferencia = await excepcionDe(transferencia);

      const todas = (await como(encargada, 'get', `${RUTA}?porPagina=1`).expect(200))
        .body as PaginaExcepcionesPago;
      const soloEfectivo = (await como(encargada, 'get', `${RUTA}?medio=efectivo`).expect(200))
        .body as PaginaExcepcionesPago;
      const cerradas = (await como(encargada, 'get', `${RUTA}?estado=cerrada`).expect(200))
        .body as PaginaExcepcionesPago;
      const unaDetalle = (await detalle(deTransferencia.id).expect(200))
        .body as DetalleExcepcionPago;

      expect(todas).toMatchObject({ total: 2, pagina: 1, porPagina: 1, totalPaginas: 2 });
      expect(todas.excepciones).toHaveLength(1);
      expect(
        soloEfectivo.excepciones.map(function (excepcion) {
          return excepcion.pago.id;
        }),
      ).toEqual([efectivo]);
      expect(cerradas.total).toBe(0);
      expect(unaDetalle).toMatchObject({
        id: deTransferencia.id,
        version: 1,
        estado: 'abierta',
        custodia: 'sin_verificar',
        custodio: null,
        resultado: null,
        pago: { id: transferencia, monto: 7000, medio: 'transferencia', estado: 'pendiente' },
        factura: { numero: factura.numero },
        accionesDisponibles: ['verificar_recepcion', 'marcar_no_recibida'],
        reembolso: null,
      });
      expect(unaDetalle.eventos).toHaveLength(1);
      expect(clavesConCosto(unaDetalle)).toEqual([]);
      expect(buscarClaves(unaDetalle, /telefono|direccion|correo|clave/i)).toEqual([]);
    });

    it('responde 404 a una excepción inexistente y 400 a un id o filtro inválido', async function () {
      await detalle(2147483647).expect(404);
      await como(encargada, 'get', `${RUTA}/abc`).expect(400);
      await como(encargada, 'get', `${RUTA}?estado=perdida`).expect(400);
      await como(encargada, 'get', `${RUTA}?porPagina=51`).expect(400);
    });
  });

  describe('acciones', function () {
    async function anuladaCon(
      medio: 'efectivo' | 'transferencia',
      monto = 10000,
      cuenta: Cuenta = encargada,
    ) {
      const factura = await crearFactura();
      const pago = await cobrar(factura, medio, monto, cuenta);
      await anularConPagos(factura);
      return { factura, pago, excepcion: await excepcionDe(pago) };
    }

    it('una transferencia pendiente se marca no recibida y cierra sin reembolso ni cambios', async function () {
      const { factura, excepcion } = await anuladaCon('transferencia');
      const antes = await foto(factura.id);

      const respuesta = await accion(excepcion.id, { accion: 'marcar_no_recibida' }).expect(201);

      const cuerpo = respuesta.body as DetalleExcepcionPago;
      expect(cuerpo).toMatchObject({
        estado: 'cerrada',
        resultado: 'no_recibida',
        version: 2,
        cerradaPor: { id: encargada.id },
        accionesDisponibles: [],
        reembolso: null,
      });
      expect(
        cuerpo.eventos.map(function (evento) {
          return evento.tipo;
        }),
      ).toEqual(['abierta', 'no_recibida']);
      expect(await foto(factura.id)).toEqual(antes);
      expect(await prisma.reembolsoPago.count({ where: { excepcionId: excepcion.id } })).toBe(0);
    });

    it('una transferencia que sí llegó queda verificada en el banco y luego devuelta, sin confirmar el pago', async function () {
      const { factura, pago, excepcion } = await anuladaCon('transferencia', 12345.67);
      const antes = await foto(factura.id);

      const verificada = await accion(excepcion.id, {
        accion: 'verificar_recepcion',
        custodia: 'banco',
        referencia: 'Ingreso 778',
      }).expect(201);
      expect(verificada.body).toMatchObject({
        estado: 'abierta',
        custodia: 'banco',
        version: 2,
        accionesDisponibles: ['devolver_al_cliente'],
      });
      const devuelta = await accion(
        excepcion.id,
        {
          accion: 'devolver_al_cliente',
          medioSalida: 'transferencia',
          entregadoPorId: dueno.id,
          referencia: 'Devolución 991',
        },
        dueno,
      ).expect(201);

      const cuerpo = devuelta.body as DetalleExcepcionPago;
      expect(cuerpo).toMatchObject({ estado: 'cerrada', resultado: 'devuelta', version: 3 });
      expect(
        cuerpo.eventos.map(function (evento) {
          return [evento.tipo, evento.registradoPor?.id, evento.referencia];
        }),
      ).toEqual([
        ['abierta', encargada.id, null],
        ['recepcion_verificada', encargada.id, 'Ingreso 778'],
        ['devuelta', dueno.id, 'Devolución 991'],
      ]);
      expect(cuerpo.reembolso).toMatchObject({
        monto: 12345.67,
        medioSalida: 'transferencia',
        entregadoPor: { id: dueno.id },
        registradoPor: { id: dueno.id },
        referencia: 'Devolución 991',
      });
      const reembolso = await prisma.reembolsoPago.findUniqueOrThrow({ where: { pagoId: pago } });
      expect(reembolso.monto.toString()).toBe('12345.67');
      expect(await foto(factura.id)).toEqual(antes);
      expect((await prisma.pago.findUniqueOrThrow({ where: { id: pago } })).confirmado).toBe(false);
    });

    it('una transferencia verificada no puede quedar en manos de una persona', async function () {
      const { excepcion } = await anuladaCon('transferencia');

      await accion(excepcion.id, {
        accion: 'verificar_recepcion',
        custodia: 'persona',
        custodioId: encargada.id,
      }).expect(409);
    });

    it('una transferencia confirmada se devuelve en efectivo por un medio distinto', async function () {
      const factura = await crearFactura();
      const pago = await cobrar(factura, 'transferencia', 8000);
      await confirmar(pago);
      await anularConPagos(factura);
      const excepcion = await excepcionDe(pago);
      const antes = await foto(factura.id);

      await accion(excepcion.id, { accion: 'marcar_no_recibida' }).expect(409);
      const respuesta = await accion(excepcion.id, {
        accion: 'devolver_al_cliente',
        medioSalida: 'efectivo',
        entregadoPorId: encargada.id,
      }).expect(201);

      expect((respuesta.body as DetalleExcepcionPago).reembolso).toMatchObject({
        monto: 8000,
        medioSalida: 'efectivo',
      });
      expect(await foto(factura.id)).toEqual(antes);
    });

    it('el efectivo registrado por error cierra sin reembolso y solo antes de cualquier entrega', async function () {
      const primero = await anuladaCon('efectivo');
      await accion(primero.excepcion.id, { accion: 'registrado_por_error' }).expect(201);
      expect(await excepcionDe(primero.pago)).toMatchObject({
        estado: 'cerrada',
        resultado: 'registrado_por_error',
      });

      const segundo = await anuladaCon('efectivo');
      await accion(segundo.excepcion.id, {
        accion: 'entregar_a_bodega',
        entregadoPorId: encargada.id,
        recibidoPorId: dueno.id,
      }).expect(201);
      await accion(segundo.excepcion.id, { accion: 'registrado_por_error' }, dueno).expect(409);
    });

    it('la entrega a la bodega guarda por separado quién entrega, quién recibe y quién registra, y sigue abierta', async function () {
      const { factura, excepcion } = await anuladaCon('efectivo', 6000);
      const antes = await foto(factura.id);

      const entregada = await accion(
        excepcion.id,
        { accion: 'entregar_a_bodega', entregadoPorId: encargada.id, recibidoPorId: dueno.id },
        desarrollador,
      ).expect(201);
      const devuelta = await accion(
        excepcion.id,
        { accion: 'devolver_al_cliente', medioSalida: 'efectivo', entregadoPorId: dueno.id },
        encargada,
      ).expect(201);

      expect(entregada.body).toMatchObject({
        estado: 'abierta',
        custodia: 'persona',
        custodio: { id: dueno.id },
      });
      const eventos = (devuelta.body as DetalleExcepcionPago).eventos;
      expect(eventos[1]).toMatchObject({
        tipo: 'entregado_a_bodega',
        entregadoPor: { id: encargada.id },
        recibidoPor: { id: dueno.id },
        registradoPor: { id: desarrollador.id },
        custodioResultante: { id: dueno.id },
      });
      expect(eventos[2]).toMatchObject({
        tipo: 'devuelta',
        entregadoPor: { id: dueno.id },
        registradoPor: { id: encargada.id },
      });
      expect(await foto(factura.id)).toEqual(antes);
    });

    it('rechaza entregas de quien no tiene el dinero, a sí mismo o a alguien sin permiso', async function () {
      const { excepcion } = await anuladaCon('efectivo');

      for (const [cuerpo, mensaje] of [
        [
          { entregadoPorId: dueno.id, recibidoPorId: encargada.id },
          'Quien entrega el dinero debe ser quien lo tiene ahora',
        ],
        [
          { entregadoPorId: encargada.id, recibidoPorId: encargada.id },
          'Quien recibe el dinero debe ser distinto de quien lo entrega',
        ],
        [
          { entregadoPorId: encargada.id, recibidoPorId: empacador.id },
          'Quien recibe el dinero debe tener permiso para resolver pagos anulados',
        ],
      ] as const) {
        const respuesta = await accion(excepcion.id, {
          accion: 'entregar_a_bodega',
          ...cuerpo,
        }).expect(409);
        expect((respuesta.body as { message: string }).message).toBe(mensaje);
      }
      await ajustarPermiso(empacador.id, 'cuadres.registrar', 'concedido');
      const conCuadres = await accion(excepcion.id, {
        accion: 'entregar_a_bodega',
        entregadoPorId: encargada.id,
        recibidoPorId: empacador.id,
      }).expect(409);
      expect((conCuadres.body as { message: string }).message).toBe(
        'Quien recibe el dinero debe tener permiso para resolver pagos anulados',
      );
      await ajustarPermiso(empacador.id, 'pagos.resolver_anulados', 'concedido');
      await accion(excepcion.id, {
        accion: 'entregar_a_bodega',
        entregadoPorId: encargada.id,
        recibidoPorId: empacador.id,
      }).expect(201);
      expect(await prisma.excepcionPagoEvento.count({ where: { excepcionId: excepcion.id } })).toBe(
        2,
      );
    });

    it('la devolución de efectivo la hace quien tiene el dinero', async function () {
      const { excepcion } = await anuladaCon('efectivo');

      await accion(excepcion.id, {
        accion: 'devolver_al_cliente',
        medioSalida: 'efectivo',
        entregadoPorId: dueno.id,
      }).expect(409);
    });

    it('una excepción cerrada no admite más acciones', async function () {
      const { excepcion } = await anuladaCon('transferencia');
      await accion(excepcion.id, { accion: 'marcar_no_recibida' }).expect(201);

      const respuesta = await accion(excepcion.id, {
        accion: 'verificar_recepcion',
        custodia: 'banco',
      }).expect(409);

      expect((respuesta.body as { message: string }).message).toBe(
        'Esta acción no está disponible para la excepción en su estado actual',
      );
    });

    it.each([
      ['sin nota', { nota: '   ' }],
      ['sin acción', { accion: undefined }],
      ['con una acción desconocida', { accion: 'aplicar_a_otra_factura' }],
      ['con una fecha inválida', { fechaHecho: '2026-13-01' }],
      ['con una clave que no es UUID', { claveIdempotencia: 'abc' }],
      ['verificar sin custodia', { accion: 'verificar_recepcion' }],
      ['devolver sin medio', { accion: 'devolver_al_cliente', entregadoPorId: 1 }],
    ])('responde 400 %s sin escribir', async function (_caso, cambios) {
      const { excepcion } = await anuladaCon('transferencia');

      await accion(excepcion.id, { accion: 'marcar_no_recibida', ...cambios }).expect(400);

      expect(await prisma.excepcionPagoEvento.count({ where: { excepcionId: excepcion.id } })).toBe(
        1,
      );
    });

    it('rechaza una fecha futura o anterior a la anulación', async function () {
      const { excepcion } = await anuladaCon('transferencia');

      const futura = await accion(excepcion.id, {
        accion: 'marcar_no_recibida',
        fechaHecho: new Date(Date.now() + 5 * 60_000).toISOString(),
      }).expect(400);
      const anterior = await accion(excepcion.id, {
        accion: 'marcar_no_recibida',
        fechaHecho: new Date(excepcion.abiertaEn.getTime() - 1).toISOString(),
      }).expect(400);

      expect((futura.body as { message: string[] }).message).toEqual([
        'La fecha del hecho no puede ser futura',
      ]);
      expect((anterior.body as { message: string[] }).message).toEqual([
        'La fecha del hecho no puede ser anterior a la anulación',
      ]);
    });
  });

  describe('versión e idempotencia', function () {
    async function abierta() {
      const factura = await crearFactura();
      const pago = await cobrar(factura, 'transferencia', 5000);
      await anularConPagos(factura);
      return excepcionDe(pago);
    }

    it('una versión vieja responde 409 con la versión actual y sin escribir', async function () {
      const excepcion = await abierta();
      await accion(excepcion.id, { accion: 'verificar_recepcion', custodia: 'banco' }).expect(201);

      const respuesta = await accion(excepcion.id, {
        accion: 'devolver_al_cliente',
        medioSalida: 'transferencia',
        entregadoPorId: dueno.id,
        versionEsperada: 1,
      }).expect(409);

      expect(respuesta.body).toMatchObject({ version: 2 });
      expect(await prisma.reembolsoPago.count({ where: { excepcionId: excepcion.id } })).toBe(0);
    });

    it('dos acciones simultáneas con la misma versión: una se aplica y la otra responde 409', async function () {
      const excepcion = await abierta();

      const respuestas = await Promise.all([
        accion(excepcion.id, { accion: 'marcar_no_recibida', versionEsperada: 1 }),
        accion(excepcion.id, {
          accion: 'verificar_recepcion',
          custodia: 'banco',
          versionEsperada: 1,
        }),
      ]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([201, 409]);
      expect(await prisma.excepcionPagoEvento.count({ where: { excepcionId: excepcion.id } })).toBe(
        2,
      );
      expect((await excepcionDe(excepcion.pagoId)).version).toBe(2);
    });

    it('un reintento idéntico responde 200 sin duplicar; con otro cuerpo u otra persona responde 409', async function () {
      const excepcion = await abierta();
      const cuerpo = {
        accion: 'marcar_no_recibida',
        claveIdempotencia: randomUUID(),
        fechaHecho: new Date().toISOString(),
        versionEsperada: 1,
      };

      await accion(excepcion.id, cuerpo).expect(201);
      const reintento = await accion(excepcion.id, cuerpo).expect(200);
      await accion(excepcion.id, { ...cuerpo, nota: 'Otra nota' }).expect(409);
      await accion(excepcion.id, cuerpo, dueno).expect(409);

      expect((reintento.body as DetalleExcepcionPago).version).toBe(2);
      expect(await prisma.excepcionPagoEvento.count({ where: { excepcionId: excepcion.id } })).toBe(
        2,
      );
    });

    it('una solicitud rechazada no consume la clave', async function () {
      const excepcion = await abierta();
      const clave = randomUUID();

      await accion(excepcion.id, {
        accion: 'marcar_no_recibida',
        claveIdempotencia: clave,
        versionEsperada: 5,
      }).expect(409);
      await accion(excepcion.id, {
        accion: 'marcar_no_recibida',
        claveIdempotencia: clave,
        versionEsperada: 1,
      }).expect(201);
    });

    it('cinco solicitudes simultáneas con la misma clave crean un solo evento', async function () {
      const excepcion = await abierta();
      const cuerpo = {
        accion: 'marcar_no_recibida',
        claveIdempotencia: randomUUID(),
        fechaHecho: new Date().toISOString(),
        versionEsperada: 1,
      };

      const respuestas = await Promise.all(
        Array.from({ length: 5 }, function () {
          return accion(excepcion.id, cuerpo);
        }),
      );

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 200, 200, 200, 201]);
      expect(await prisma.excepcionPagoEvento.count({ where: { excepcionId: excepcion.id } })).toBe(
        2,
      );
    });
  });

  describe('permisos', function () {
    async function abierta() {
      const factura = await crearFactura();
      const pago = await cobrar(factura, 'transferencia', 5000);
      await anularConPagos(factura);
      return excepcionDe(pago);
    }

    it('dueño, encargada y desarrollador consultan y resuelven', async function () {
      const excepcion = await abierta();

      for (const cuenta of [dueno, encargada, desarrollador]) {
        await como(cuenta, 'get', RUTA).expect(200);
        await detalle(excepcion.id, cuenta).expect(200);
      }
      await accion(excepcion.id, { accion: 'marcar_no_recibida' }, desarrollador).expect(201);
    });

    it('empacador, repartidor y cliente reciben 403, y sin sesión 401', async function () {
      const excepcion = await abierta();

      for (const cuenta of [empacador, distribuidor, cliente]) {
        const listado = await como(cuenta, 'get', RUTA).expect(403);
        expect((listado.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
        await detalle(excepcion.id, cuenta).expect(403);
        await accion(excepcion.id, { accion: 'marcar_no_recibida' }, cuenta).expect(403);
      }
      await request(app.getHttpServer()).get(RUTA).expect(401);
      expect(await prisma.excepcionPagoEvento.count({ where: { excepcionId: excepcion.id } })).toBe(
        1,
      );
    });

    it('quitar el permiso lo retira y concederlo lo habilita con el mismo token', async function () {
      const excepcion = await abierta();
      await ajustarPermiso(encargada.id, 'pagos.resolver_anulados', 'quitado');
      await ajustarPermiso(empacador.id, 'pagos.resolver_anulados', 'concedido');

      await como(encargada, 'get', RUTA).expect(403);
      await accion(excepcion.id, { accion: 'marcar_no_recibida' }, empacador).expect(201);
    });

    it('las bandejas antiguas siguen en solo lectura con pagos.confirmar y cuadres.registrar, e incluyen confirmados', async function () {
      const factura = await crearFactura();
      const confirmada = await cobrar(factura, 'transferencia', 4000);
      await confirmar(confirmada);
      const efectivo = await cobrar(factura, 'efectivo', 1000);
      await anularConPagos(factura);
      await ajustarPermiso(encargada.id, 'pagos.resolver_anulados', 'quitado');

      const transferencias = (
        await como(encargada, 'get', '/api/finanzas/cobros/transferencias-en-revision').expect(200)
      ).body as PagosEnRevision;
      const efectivos = (
        await como(encargada, 'get', '/api/finanzas/cuadres/efectivo-en-revision').expect(200)
      ).body as PagosEnRevision;

      expect(
        transferencias.pagos.map(function (pago) {
          return pago.id;
        }),
      ).toContain(confirmada);
      expect(
        efectivos.pagos.map(function (pago) {
          return pago.id;
        }),
      ).toContain(efectivo);

      await accion(
        (await excepcionDe(efectivo)).id,
        { accion: 'registrado_por_error' },
        dueno,
      ).expect(201);
      const despues = (
        await como(encargada, 'get', '/api/finanzas/cuadres/efectivo-en-revision').expect(200)
      ).body as PagosEnRevision;
      expect(
        despues.pagos.map(function (pago) {
          return pago.id;
        }),
      ).not.toContain(efectivo);
    });
  });

  describe('integridad en la base', function () {
    it('eventos y reembolsos no se pueden modificar ni borrar', async function () {
      const factura = await crearFactura();
      const pago = await cobrar(factura, 'transferencia', 2000);
      await confirmar(pago);
      await anularConPagos(factura);
      const excepcion = await excepcionDe(pago);
      await accion(excepcion.id, {
        accion: 'devolver_al_cliente',
        medioSalida: 'transferencia',
        entregadoPorId: dueno.id,
      }).expect(201);
      const evento = await prisma.excepcionPagoEvento.findFirstOrThrow({
        where: { excepcionId: excepcion.id, tipo: 'devuelta' },
      });

      await expect(
        prisma.excepcionPagoEvento.update({ where: { id: evento.id }, data: { nota: 'Cambio' } }),
      ).rejects.toThrow(/excepciones_pago_eventos_inmutable/);
      await expect(prisma.excepcionPagoEvento.delete({ where: { id: evento.id } })).rejects.toThrow(
        /excepciones_pago_eventos_inmutable/,
      );
      await expect(
        prisma.reembolsoPago.update({ where: { pagoId: pago }, data: { referencia: 'X' } }),
      ).rejects.toThrow(/reembolsos_pago_inmutable/);
      await expect(prisma.reembolsoPago.delete({ where: { pagoId: pago } })).rejects.toThrow(
        /reembolsos_pago_inmutable/,
      );
    });

    it('no se abre una excepción sobre una factura vigente ni se reactiva una anulada', async function () {
      const vigente = await crearFactura();
      const pagoVigente = await cobrar(vigente, 'efectivo', 1000);
      const anulada = await crearFactura();
      await anular(anulada).expect(200);

      await expect(
        prisma.excepcionPago.create({
          data: {
            pagoId: pagoVigente,
            facturaId: vigente.id,
            custodia: 'persona',
            custodioId: encargada.id,
            abiertaEn: new Date(),
            abiertaPorId: encargada.id,
          },
        }),
      ).rejects.toThrow(/excepciones_pago_factura_no_anulada/);
      await expect(
        prisma.factura.update({ where: { id: anulada.id }, data: { estado: 'pendiente' } }),
      ).rejects.toThrow(/facturas_anulacion_definitiva/);
    });
  });

  describe('carga histórica', function () {
    async function anuladaHeredada(cancelacion: Date) {
      const factura = await crearFactura();
      await prisma.pedido.update({
        where: { id: factura.pedidoId },
        data: {
          estado: 'cancelado',
          canceladoPorId: dueno.id,
          fechaCancelacion: cancelacion,
          motivoCancelacion: 'Heredada',
        },
      });
      await prisma.factura.update({ where: { id: factura.id }, data: { estado: 'anulada' } });
      return factura;
    }

    function pagoHeredado(
      factura: Creada,
      datos: {
        medio: 'efectivo' | 'transferencia';
        confirmado: boolean;
        cuadreId?: number | null;
      },
    ) {
      return prisma.pago.create({
        data: {
          facturaId: factura.id,
          monto: 1000,
          medio: datos.medio,
          recibidoPorId: distribuidor.id,
          confirmado: datos.confirmado,
          confirmadoPorId: datos.confirmado ? encargada.id : null,
          cuadreId: datos.cuadreId ?? null,
        },
      });
    }

    it('deduce la custodia solo con datos ciertos, deja los incoherentes sin verificar y es idempotente', async function () {
      const cancelacion = new Date('2026-11-10T12:00:00.000Z');
      const factura = await anuladaHeredada(cancelacion);
      const cuadre = await prisma.cuadreEfectivo.create({
        data: {
          distribuidorId: distribuidor.id,
          recibidoPorId: encargada.id,
          montoEsperado: 1000,
          montoEntregado: 1000,
          diferencia: 0,
        },
      });
      cuadres.add(cuadre.id);
      const casos = [
        [{ medio: 'transferencia', confirmado: false }, 'sin_verificar', null, false],
        [{ medio: 'transferencia', confirmado: true }, 'banco', null, false],
        [{ medio: 'efectivo', confirmado: false }, 'persona', distribuidor.id, false],
        [
          { medio: 'efectivo', confirmado: true, cuadreId: cuadre.id },
          'persona',
          encargada.id,
          false,
        ],
        [{ medio: 'efectivo', confirmado: true }, 'sin_verificar', null, true],
        [
          { medio: 'transferencia', confirmado: true, cuadreId: cuadre.id },
          'sin_verificar',
          null,
          true,
        ],
      ] as const;
      const creados = [];
      for (const [datos] of casos) {
        creados.push(await pagoHeredado(factura, datos));
      }

      const insertadas = await cargarExcepcionesHistoricas(prisma);
      const repetidas = await cargarExcepcionesHistoricas(prisma);

      expect(insertadas).toBe(casos.length);
      expect(repetidas).toBe(0);
      for (const [indice, [, custodia, custodioId, incoherente]] of casos.entries()) {
        const excepcion = await excepcionDe(creados[indice].id);
        expect(excepcion).toMatchObject({
          estado: 'abierta',
          custodia,
          custodioId,
          cargaInicial: true,
          abiertaPorId: dueno.id,
          abiertaEn: cancelacion,
          version: 1,
        });
        const [apertura] = await prisma.excepcionPagoEvento.findMany({
          where: { excepcionId: excepcion.id },
        });
        expect(apertura).toMatchObject({
          tipo: 'abierta',
          registradoPorId: dueno.id,
          fechaHecho: cancelacion,
          custodiaResultante: custodia,
        });
        expect(apertura.nota).toMatch(
          incoherente ? /^Custodia no determinable al cargar el historial/ : /^Abierta al cargar/,
        );
      }
      const incoherenteEfectivo = (await detalle((await excepcionDe(creados[4].id)).id).expect(200))
        .body as DetalleExcepcionPago;
      expect(incoherenteEfectivo.accionesDisponibles).toEqual([
        'verificar_recepcion',
        'registrado_por_error',
      ]);
      await accion(incoherenteEfectivo.id, {
        accion: 'verificar_recepcion',
        custodia: 'persona',
        custodioId: distribuidor.id,
      }).expect(201);
      expect(await excepcionDe(creados[4].id)).toMatchObject({
        custodia: 'persona',
        custodioId: distribuidor.id,
      });
    });

    it('sin datos de cancelación usa el último cambio de la factura y deja sin autor la apertura', async function () {
      const factura = await crearFactura();
      await prisma.pedido.update({
        where: { id: factura.pedidoId },
        data: { estado: 'cancelado' },
      });
      await prisma.factura.update({ where: { id: factura.id }, data: { estado: 'anulada' } });
      const pago = await pagoHeredado(factura, { medio: 'transferencia', confirmado: false });
      const actualizada = await prisma.factura.findUniqueOrThrow({ where: { id: factura.id } });

      await cargarExcepcionesHistoricas(prisma);

      const excepcion = await excepcionDe(pago.id);
      expect(excepcion).toMatchObject({
        abiertaPorId: null,
        cargaInicial: true,
        abiertaEn: actualizada.actualizadoEn,
      });
    });
  });

  describe('carreras con la anulación', function () {
    it('cobrar y anular a la vez: o se anula sin pagos ni excepciones, o se cobra y la anulación responde 409', async function () {
      const factura = await crearFactura();

      const [cobro, anulacion] = await Promise.all([
        como(dueno, 'post', `/api/finanzas/facturas/${factura.numero}/pagos`).send({
          monto: 1000,
          medio: 'efectivo',
          claveIdempotencia: randomUUID(),
        }),
        anular(factura),
      ]);

      const pagos = await prisma.pago.findMany({ where: { facturaId: factura.id } });
      const estado = (await prisma.factura.findUniqueOrThrow({ where: { id: factura.id } })).estado;
      if (anulacion.status === 200) {
        expect(cobro.status).toBe(404);
        expect(pagos).toHaveLength(0);
        expect(estado).toBe('anulada');
      } else {
        expect(anulacion.status).toBe(409);
        expect(cobro.status).toBe(201);
        expect(pagos).toHaveLength(1);
        expect(estado).not.toBe('anulada');
      }
      expect(await prisma.excepcionPago.count({ where: { facturaId: factura.id } })).toBe(0);
    });

    it('con una transferencia pendiente, anular responde 409 aunque se confirme a la vez', async function () {
      const factura = await crearFactura();
      const pago = await cobrar(factura, 'transferencia', 2000);

      const [confirmacion, anulacion] = await Promise.all([
        como(encargada, 'post', `/api/finanzas/pagos/${pago}/confirmar`),
        anular(factura, dueno),
      ]);

      expect(anulacion.status).toBe(409);
      expect(confirmacion.status).toBe(200);
      expect((await prisma.pago.findUniqueOrThrow({ where: { id: pago } })).confirmado).toBe(true);
      expect(
        (await prisma.factura.findUniqueOrThrow({ where: { id: factura.id } })).estado,
      ).not.toBe('anulada');
      expect(await prisma.excepcionPago.count({ where: { facturaId: factura.id } })).toBe(0);
    });
  });
});
