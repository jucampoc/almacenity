import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  DetalleDevolucion,
  EstadoPedido,
  Permiso,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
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
const CONTRASENA_PRUEBA = 'clave-registro-dev-1';
const PREFIJO_TELEFONO = '3990012';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_NO_ENTREGADO = 'Solo se pueden registrar devoluciones de pedidos entregados';
const MENSAJE_LINEA_AJENA = 'La línea indicada no pertenece a este pedido';
const VENDIDAS_SIMPLE = 4;
const VENDIDAS_AZUL = 3;

interface Escenario {
  pedidoId: number;
  numero: number;
  detalleSimple: number;
  detalleAzul: number;
}

describe('Registro de devoluciones (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let varianteSimple: number;
  let varianteAzul: number;
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function registrar(numero: number | string, cuerpo: object, token = tokenEncargada) {
    return request(app.getHttpServer())
      .post(`/api/ventas/pedidos/${numero}/devoluciones`)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  async function crearEscenario(estado: EstadoPedido = 'entregado'): Promise<Escenario> {
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado,
        total: VENDIDAS_SIMPLE * 9900 + VENDIDAS_AZUL * 22000,
        detalles: {
          create: [
            {
              varianteId: varianteSimple,
              cantidad: VENDIDAS_SIMPLE,
              precioUnitario: 9900,
              costoUnitario: 5000,
            },
            {
              varianteId: varianteAzul,
              cantidad: VENDIDAS_AZUL,
              precioUnitario: 22000,
              costoUnitario: 14000,
            },
          ],
        },
      },
      include: { detalles: true },
    });
    pedidos.add(pedido.id);
    function detalle(varianteId: number) {
      return (
        pedido.detalles.find(function (actual) {
          return actual.varianteId === varianteId;
        }) as { id: number }
      ).id;
    }
    return {
      pedidoId: pedido.id,
      numero: pedido.numero,
      detalleSimple: detalle(varianteSimple),
      detalleAzul: detalle(varianteAzul),
    };
  }

  function devolucionesDe(pedidoDetalleId: number) {
    return prisma.devolucion.findMany({ where: { pedidoDetalleId }, orderBy: { id: 'asc' } });
  }

  async function totalDevuelto(pedidoDetalleId: number) {
    const resultado = await prisma.devolucion.aggregate({
      where: { pedidoDetalleId, estado: { in: ['pendiente', 'aprobada'] } },
      _sum: { cantidad: true },
    });
    return resultado._sum.cantidad ?? 0;
  }

  async function sinDevoluciones(escenario: Escenario) {
    expect(
      await prisma.devolucion.count({
        where: { pedidoDetalle: { pedidoId: escenario.pedidoId } },
      }),
    ).toBe(0);
  }

  function solicitud(pedidoDetalleId: number, cantidad = 1, motivo = 'Llegó con la tapa rota') {
    return { pedidoDetalleId, cantidad, motivo };
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Registro devoluciones e2e ${sufijo}`,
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

  async function limpiarUsuarios() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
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
    await limpiarUsuarios();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    varianteSimple = (
      await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo: 'P-001' } },
        orderBy: { id: 'asc' },
      })
    ).id;
    varianteAzul = (
      await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo: 'P-007' }, nombre: 'Azul' },
      })
    ).id;
  });

  afterEach(async function () {
    const ids = [...pedidos];
    const devolucion = { pedidoDetalle: { pedidoId: { in: ids } } };
    await prisma.devolucionFoto.deleteMany({ where: { devolucion } });
    await prisma.devolucion.deleteMany({ where: devolucion });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('respuesta', function () {
    it('crea la devolución pendiente, sin crédito ni movimientos, y responde 201 con el detalle', async function () {
      const escenario = await crearEscenario();
      const variante = await prisma.variante.findUniqueOrThrow({ where: { id: varianteAzul } });
      const movimientos = await prisma.movimientoInventario.count();

      const respuesta = await registrar(
        escenario.numero,
        solicitud(escenario.detalleAzul, 2, '  Manchada de fábrica  '),
      ).expect(201);

      const detalle = respuesta.body as DetalleDevolucion;
      const [fila] = await devolucionesDe(escenario.detalleAzul);
      expect(detalle).toMatchObject({
        id: fila.id,
        estado: 'pendiente',
        cantidad: 2,
        motivo: 'Manchada de fábrica',
        montoCredito: 0,
        fotos: [],
        resolucion: null,
        pedido: { numero: escenario.numero, estado: 'entregado' },
        cliente: { id: idCliente },
        linea: { varianteId: varianteAzul, cantidadPedida: VENDIDAS_AZUL, precioUnitario: 22000 },
      });
      expect(fila).toMatchObject({
        estado: 'pendiente',
        cantidad: 2,
        motivo: 'Manchada de fábrica',
        resueltoPorId: null,
        fechaResolucion: null,
        origen: 'persona',
      });
      expect(Number(fila.montoCredito)).toBe(0);
      expect(await prisma.movimientoInventario.count()).toBe(movimientos);
      expect(await prisma.variante.findUniqueOrThrow({ where: { id: varianteAzul } })).toEqual(
        variante,
      );
    });
  });

  describe('permisos', function () {
    it('el desarrollador recibe 403 sin crear nada (D156)', async function () {
      const escenario = await crearEscenario();
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await registrar(
        escenario.numero,
        solicitud(escenario.detalleSimple),
        desarrollador.token,
      ).expect(403);

      await sinDevoluciones(escenario);
    });

    it.each([
      [
        'dueño',
        function () {
          return tokenDueno;
        },
      ],
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s recibe 403 sin crear nada', async function (_rol, token) {
      const escenario = await crearEscenario();

      const respuesta = await registrar(
        escenario.numero,
        solicitud(escenario.detalleSimple),
        token(),
      ).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      await sinDevoluciones(escenario);
    });

    it('sin sesión responde 401', async function () {
      const escenario = await crearEscenario();

      await request(app.getHttpServer())
        .post(`/api/ventas/pedidos/${escenario.numero}/devoluciones`)
        .send(solicitud(escenario.detalleSimple))
        .expect(401);
      await sinDevoluciones(escenario);
    });

    it('conceder el permiso da acceso y quitarlo lo retira con el mismo token', async function () {
      const escenario = await crearEscenario();
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await registrar(escenario.numero, solicitud(escenario.detalleSimple), empacador.token).expect(
        403,
      );

      await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

      await registrar(escenario.numero, solicitud(escenario.detalleSimple), empacador.token).expect(
        201,
      );
      await registrar(escenario.numero, solicitud(escenario.detalleAzul), encargada.token).expect(
        403,
      );
      expect(await devolucionesDe(escenario.detalleAzul)).toEqual([]);
    });
  });

  describe('validación', function () {
    it.each([
      ['sin cuerpo', {}],
      ['sin línea', { cantidad: 1, motivo: 'Rota' }],
      ['sin cantidad', { pedidoDetalleId: 'LINEA', motivo: 'Rota' }],
      ['sin motivo', { pedidoDetalleId: 'LINEA', cantidad: 1 }],
      ['cantidad 0', { pedidoDetalleId: 'LINEA', cantidad: 0, motivo: 'Rota' }],
      ['cantidad negativa', { pedidoDetalleId: 'LINEA', cantidad: -1, motivo: 'Rota' }],
      ['cantidad decimal', { pedidoDetalleId: 'LINEA', cantidad: 1.5, motivo: 'Rota' }],
      ['cantidad en texto', { pedidoDetalleId: 'LINEA', cantidad: '1', motivo: 'Rota' }],
      ['cantidad excesiva', { pedidoDetalleId: 'LINEA', cantidad: 10001, motivo: 'Rota' }],
      ['línea 0', { pedidoDetalleId: 0, cantidad: 1, motivo: 'Rota' }],
      ['línea decimal', { pedidoDetalleId: 1.5, cantidad: 1, motivo: 'Rota' }],
      ['línea en texto', { pedidoDetalleId: 'abc', cantidad: 1, motivo: 'Rota' }],
      ['motivo vacío', { pedidoDetalleId: 'LINEA', cantidad: 1, motivo: '' }],
      ['motivo corto tras recortar', { pedidoDetalleId: 'LINEA', cantidad: 1, motivo: '  ab  ' }],
      ['motivo largo', { pedidoDetalleId: 'LINEA', cantidad: 1, motivo: 'a'.repeat(501) }],
      ['motivo numérico', { pedidoDetalleId: 'LINEA', cantidad: 1, motivo: 123 }],
      [
        'propiedad extra',
        { pedidoDetalleId: 'LINEA', cantidad: 1, motivo: 'Rota', estado: 'aprobada' },
      ],
    ])('rechaza el cuerpo %s con 400 sin crear nada', async function (_caso, cuerpo) {
      const escenario = await crearEscenario();
      const conLinea =
        (cuerpo as { pedidoDetalleId?: unknown }).pedidoDetalleId === 'LINEA'
          ? { ...cuerpo, pedidoDetalleId: escenario.detalleSimple }
          : cuerpo;

      await registrar(escenario.numero, conLinea).expect(400);

      await sinDevoluciones(escenario);
    });

    it('acepta un motivo de 500 caracteres', async function () {
      const escenario = await crearEscenario();

      await registrar(
        escenario.numero,
        solicitud(escenario.detalleSimple, 1, 'a'.repeat(500)),
      ).expect(201);
    });

    it.each(['abc', '1.5', '2e3'])('el número de pedido %s responde 400', async function (numero) {
      await registrar(numero, solicitud(1)).expect(400);
    });

    it.each([99999999, 2147483648])(
      'el pedido inexistente %s responde 404',
      async function (numero) {
        const respuesta = await registrar(numero, solicitud(1)).expect(404);

        expect(mensaje(respuesta)).toBe('El pedido no existe');
      },
    );

    it.each(['pendiente', 'facturado', 'empacado', 'en_reparto', 'cancelado'] as const)(
      'un pedido %s responde 409 sin crear nada',
      async function (estado) {
        const escenario = await crearEscenario(estado);

        const respuesta = await registrar(
          escenario.numero,
          solicitud(escenario.detalleSimple),
        ).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_ENTREGADO);
        await sinDevoluciones(escenario);
      },
    );

    it('una línea de otro pedido responde 400 sin crear nada', async function () {
      const escenario = await crearEscenario();
      const otro = await crearEscenario();

      const respuesta = await registrar(escenario.numero, solicitud(otro.detalleSimple)).expect(
        400,
      );

      expect(mensaje(respuesta)).toBe(MENSAJE_LINEA_AJENA);
      await sinDevoluciones(escenario);
      await sinDevoluciones(otro);
    });

    it.each([99999999, 2147483648])('la línea inexistente %s responde 400', async function (linea) {
      const escenario = await crearEscenario();

      const respuesta = await registrar(escenario.numero, solicitud(linea)).expect(400);

      expect(mensaje(respuesta)).toBe(MENSAJE_LINEA_AJENA);
      await sinDevoluciones(escenario);
    });
  });

  describe('límites de cantidad', function () {
    it('permite completar exactamente lo vendido y rechaza una unidad más', async function () {
      const escenario = await crearEscenario();
      await registrar(escenario.numero, solicitud(escenario.detalleSimple, 3)).expect(201);
      await registrar(escenario.numero, solicitud(escenario.detalleSimple, 1)).expect(201);

      const respuesta = await registrar(
        escenario.numero,
        solicitud(escenario.detalleSimple, 1),
      ).expect(409);

      expect(mensaje(respuesta)).toBe(
        'Ya hay devoluciones por las 4 unidades vendidas de esta línea',
      );
      expect(await totalDevuelto(escenario.detalleSimple)).toBe(VENDIDAS_SIMPLE);
    });

    it('indica cuántas unidades quedan cuando la solicitud las supera', async function () {
      const escenario = await crearEscenario();
      await registrar(escenario.numero, solicitud(escenario.detalleSimple, 2)).expect(201);

      const respuesta = await registrar(
        escenario.numero,
        solicitud(escenario.detalleSimple, 3),
      ).expect(409);

      expect(mensaje(respuesta)).toBe(
        'Solo se puede devolver 2 unidades más de esta línea (se vendieron 4)',
      );
      const unidad = await registrar(
        escenario.numero,
        solicitud(escenario.detalleAzul, VENDIDAS_AZUL + 1),
      ).expect(409);
      expect(mensaje(unidad)).toBe(
        'Solo se puede devolver 3 unidades más de esta línea (se vendieron 3)',
      );
    });

    it('las aprobadas cuentan y las rechazadas no', async function () {
      const escenario = await crearEscenario();
      await registrar(escenario.numero, solicitud(escenario.detalleSimple, 2)).expect(201);
      await registrar(escenario.numero, solicitud(escenario.detalleSimple, 2)).expect(201);
      const [primera, segunda] = await devolucionesDe(escenario.detalleSimple);
      await prisma.devolucion.update({ where: { id: primera.id }, data: { estado: 'aprobada' } });
      await prisma.devolucion.update({ where: { id: segunda.id }, data: { estado: 'rechazada' } });

      await registrar(escenario.numero, solicitud(escenario.detalleSimple, 2)).expect(201);
      const exceso = await registrar(
        escenario.numero,
        solicitud(escenario.detalleSimple, 1),
      ).expect(409);

      expect(mensaje(exceso)).toBe('Ya hay devoluciones por las 4 unidades vendidas de esta línea');
      expect(await totalDevuelto(escenario.detalleSimple)).toBe(VENDIDAS_SIMPLE);
    });

    it('el límite es por línea', async function () {
      const escenario = await crearEscenario();

      await registrar(escenario.numero, solicitud(escenario.detalleSimple, VENDIDAS_SIMPLE)).expect(
        201,
      );
      await registrar(escenario.numero, solicitud(escenario.detalleAzul, VENDIDAS_AZUL)).expect(
        201,
      );
    });
  });

  describe('concurrencia', function () {
    it('solicitudes simultáneas no superan lo vendido', async function () {
      const escenario = await crearEscenario();

      const respuestas = await Promise.all(
        Array.from({ length: 7 }, function () {
          return registrar(escenario.numero, solicitud(escenario.detalleSimple, 1));
        }),
      );

      const estados = respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort();
      expect(estados).toEqual([201, 201, 201, 201, 409, 409, 409]);
      expect(await totalDevuelto(escenario.detalleSimple)).toBe(VENDIDAS_SIMPLE);
      expect(await devolucionesDe(escenario.detalleSimple)).toHaveLength(VENDIDAS_SIMPLE);
    });

    it('dos solicitudes que juntas superan lo vendido: solo una se registra', async function () {
      const escenario = await crearEscenario();

      const [tres, dos] = await Promise.all([
        registrar(escenario.numero, solicitud(escenario.detalleSimple, 3)),
        registrar(escenario.numero, solicitud(escenario.detalleSimple, 2)),
      ]);

      expect([tres.status, dos.status].sort()).toEqual([201, 409]);
      const total = await totalDevuelto(escenario.detalleSimple);
      expect(total).toBe(tres.status === 201 ? 3 : 2);
      expect(total).toBeLessThanOrEqual(VENDIDAS_SIMPLE);
    });

    it('registrar y resolver a la vez sobre el mismo pedido no dejan el total por encima de lo vendido', async function () {
      const escenario = await crearEscenario();
      await registrar(escenario.numero, solicitud(escenario.detalleAzul, 2)).expect(201);
      const [pendiente] = await devolucionesDe(escenario.detalleAzul);

      const [rechazo, nueva] = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/ventas/devoluciones/${pendiente.id}/resolver`)
          .set('Authorization', `Bearer ${tokenEncargada}`)
          .send({ estado: 'rechazada' }),
        registrar(escenario.numero, solicitud(escenario.detalleAzul, 2)),
      ]);

      expect(rechazo.status).toBe(200);
      expect([201, 409]).toContain(nueva.status);
      const total = await totalDevuelto(escenario.detalleAzul);
      expect(total).toBe(nueva.status === 201 ? 2 : 0);
      expect(total).toBeLessThanOrEqual(VENDIDAS_AZUL);
    });
  });
});
