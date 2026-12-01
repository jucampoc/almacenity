import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { DetalleDevolucion, Permiso, RespuestaInicioSesion } from '@almacenity/tipos';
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
const CONTRASENA_PRUEBA = 'clave-resolucion-1';
const PREFIJO_TELEFONO = '3990011';
const RUTA = '/api/ventas/devoluciones';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_INEXISTENTE = 'La devolución no existe';
const MENSAJE_SIN_FACTURA =
  'El pedido de esta devolución no tiene una factura vigente donde aplicar el crédito';
const PRECIO_SIMPLE = 9900;
const PRECIO_AZUL = 22000;
const TOTAL = 4 * PRECIO_SIMPLE + 3 * PRECIO_AZUL;

type Factura = 'vigente' | 'anulada' | 'ninguna';

interface Escenario {
  pedidoId: number;
  facturaId: number | null;
  detalleSimple: number;
  detalleAzul: number;
}

describe('Resolución de devoluciones (e2e)', function () {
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

  function resolver(id: number | string, cuerpo: object, token = tokenEncargada) {
    return request(app.getHttpServer())
      .post(`${RUTA}/${id}/resolver`)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  async function crearEscenario(
    opciones: { factura?: Factura; saldo?: number } = {},
  ): Promise<Escenario> {
    const factura = opciones.factura ?? 'vigente';
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: factura === 'anulada' ? 'cancelado' : 'entregado',
        total: TOTAL,
        detalles: {
          create: [
            {
              varianteId: varianteSimple,
              cantidad: 4,
              precioUnitario: PRECIO_SIMPLE,
              costoUnitario: 5000,
            },
            {
              varianteId: varianteAzul,
              cantidad: 3,
              precioUnitario: PRECIO_AZUL,
              costoUnitario: 14000,
            },
          ],
        },
      },
      include: { detalles: true },
    });
    pedidos.add(pedido.id);
    let facturaId: number | null = null;
    if (factura !== 'ninguna') {
      const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
      facturaId = (
        await prisma.factura.create({
          data: {
            empresaId: EMPRESA_INICIAL_ID,
            numero: (maximo._max.numero ?? 0) + 1,
            pedidoId: pedido.id,
            formaPago: 'contado',
            total: TOTAL,
            saldo: opciones.saldo ?? TOTAL,
            estado: factura === 'anulada' ? 'anulada' : 'pendiente',
          },
        })
      ).id;
    }
    function detalle(varianteId: number) {
      return (
        pedido.detalles.find(function (actual) {
          return actual.varianteId === varianteId;
        }) as { id: number }
      ).id;
    }
    return {
      pedidoId: pedido.id,
      facturaId,
      detalleSimple: detalle(varianteSimple),
      detalleAzul: detalle(varianteAzul),
    };
  }

  async function crearDevolucion(pedidoDetalleId: number, cantidad = 1) {
    return (
      await prisma.devolucion.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          pedidoDetalleId,
          cantidad,
          motivo: 'Llegó con la tapa rota',
        },
      })
    ).id;
  }

  function leerDevolucion(id: number) {
    return prisma.devolucion.findUniqueOrThrow({ where: { id } });
  }

  function leerFactura(id: number | null) {
    return prisma.factura.findUniqueOrThrow({ where: { id: id as number } });
  }

  function movimientosDe(pedidoId: number) {
    return prisma.movimientoInventario.findMany({
      where: { pedidoId },
      orderBy: { id: 'asc' },
    });
  }

  function leerVariante(id: number) {
    return prisma.variante.findUniqueOrThrow({
      where: { id },
      select: { stockActual: true, stockReservado: true, costoPromedio: true },
    });
  }

  async function sinCambios(escenario: Escenario, id: number) {
    expect(await leerDevolucion(id)).toMatchObject({
      estado: 'pendiente',
      resueltoPorId: null,
      fechaResolucion: null,
    });
    expect(Number((await leerDevolucion(id)).montoCredito)).toBe(0);
    if (escenario.facturaId !== null) {
      expect(Number((await leerFactura(escenario.facturaId)).saldo)).toBeGreaterThan(0);
    }
    expect(await movimientosDe(escenario.pedidoId)).toEqual([]);
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Resolución e2e ${sufijo}`,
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
    await prisma.movimientoInventario.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.devolucionFoto.deleteMany({ where: { devolucion } });
    await prisma.devolucion.deleteMany({ where: devolucion });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el desarrollador puede resolver', async function () {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleSimple);
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await resolver(id, { estado: 'rechazada' }, desarrollador.token).expect(200);

      expect(await leerDevolucion(id)).toMatchObject({
        estado: 'rechazada',
        resueltoPorId: desarrollador.id,
      });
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
    ])('el %s recibe 403 y la devolución no cambia', async function (_rol, token) {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleAzul);

      const respuesta = await resolver(id, { estado: 'aprobada' }, token()).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      await sinCambios(escenario, id);
      expect(Number((await leerFactura(escenario.facturaId)).saldo)).toBe(TOTAL);
    });

    it('sin sesión responde 401', async function () {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleSimple);

      await request(app.getHttpServer())
        .post(`${RUTA}/${id}/resolver`)
        .send({ estado: 'aprobada' })
        .expect(401);
      await sinCambios(escenario, id);
    });

    it('conceder el permiso da acceso y quitarlo lo retira con el mismo token', async function () {
      const escenario = await crearEscenario();
      const primera = await crearDevolucion(escenario.detalleSimple);
      const segunda = await crearDevolucion(escenario.detalleAzul);
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await resolver(primera, { estado: 'rechazada' }, empacador.token).expect(403);

      await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

      await resolver(primera, { estado: 'rechazada' }, empacador.token).expect(200);
      await resolver(segunda, { estado: 'rechazada' }, encargada.token).expect(403);
      expect((await leerDevolucion(segunda)).estado).toBe('pendiente');
    });
  });

  describe('validación', function () {
    it.each([
      [{}],
      [{ estado: 'pendiente' }],
      [{ estado: 'APROBADA' }],
      [{ estado: 1 }],
      [{ estado: 'aprobada', montoCredito: 1 }],
    ])('rechaza el cuerpo %j con 400 sin cambios', async function (cuerpo) {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleSimple);

      await resolver(id, cuerpo).expect(400);

      await sinCambios(escenario, id);
    });

    it.each(['abc', '1.5', '2e3'])('el id %s responde 400', async function (id) {
      const respuesta = await resolver(id, { estado: 'aprobada' }).expect(400);

      expect(mensaje(respuesta)).toEqual(['El id debe ser un número entero']);
    });

    it.each([99999999, 0, 2147483648])('el id %s responde 404', async function (id) {
      const respuesta = await resolver(id, { estado: 'aprobada' }).expect(404);

      expect(mensaje(respuesta)).toBe(MENSAJE_INEXISTENTE);
    });
  });

  describe('transiciones', function () {
    it('aprobar fija el crédito, quién y cuándo, y responde el detalle', async function () {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleAzul, 2);
      const antes = Date.now();

      const respuesta = await resolver(id, { estado: 'aprobada' }).expect(200);

      const detalle = respuesta.body as DetalleDevolucion;
      const encargada = await prisma.usuario.findUniqueOrThrow({ where: { id: idEncargada } });
      expect(detalle).toMatchObject({
        id,
        estado: 'aprobada',
        cantidad: 2,
        montoCredito: 2 * PRECIO_AZUL,
        resolucion: { usuario: { id: idEncargada, nombre: encargada.nombre } },
      });
      const fila = await leerDevolucion(id);
      expect(fila).toMatchObject({ estado: 'aprobada', resueltoPorId: idEncargada });
      expect(Number(fila.montoCredito)).toBe(2 * PRECIO_AZUL);
      expect(fila.fechaResolucion!.getTime()).toBeGreaterThanOrEqual(antes - 1000);
      expect(fila.fechaResolucion!.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
      expect(detalle.resolucion?.fecha).toBe(fila.fechaResolucion!.toISOString());
    });

    it('rechazar deja el crédito en cero, no toca la factura ni el inventario', async function () {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleAzul, 2);
      const variante = await leerVariante(varianteAzul);

      const respuesta = await resolver(id, { estado: 'rechazada' }).expect(200);

      expect(respuesta.body).toMatchObject({ estado: 'rechazada', montoCredito: 0 });
      expect(await leerDevolucion(id)).toMatchObject({
        estado: 'rechazada',
        resueltoPorId: idEncargada,
      });
      expect(Number((await leerFactura(escenario.facturaId)).saldo)).toBe(TOTAL);
      expect(await movimientosDe(escenario.pedidoId)).toEqual([]);
      expect(await leerVariante(varianteAzul)).toEqual(variante);
    });

    it.each(['aprobada', 'rechazada'] as const)(
      'repetir la misma resolución %s responde 200 sin volver a aplicarla',
      async function (estado) {
        const escenario = await crearEscenario();
        const id = await crearDevolucion(escenario.detalleSimple, 2);
        const primera = await resolver(id, { estado }).expect(200);
        const despues = {
          devolucion: await leerDevolucion(id),
          factura: await leerFactura(escenario.facturaId),
          movimientos: await movimientosDe(escenario.pedidoId),
        };

        const segunda = await resolver(id, { estado }).expect(200);

        expect(segunda.body).toEqual(primera.body);
        expect(await leerDevolucion(id)).toEqual(despues.devolucion);
        expect(await leerFactura(escenario.facturaId)).toEqual(despues.factura);
        expect(await movimientosDe(escenario.pedidoId)).toEqual(despues.movimientos);
      },
    );

    it.each([
      ['aprobada', 'rechazada'],
      ['rechazada', 'aprobada'],
    ] as const)('una devolución %s no se puede cambiar a %s', async function (primero, despues) {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleSimple);
      await resolver(id, { estado: primero }).expect(200);
      const antes = {
        devolucion: await leerDevolucion(id),
        factura: await leerFactura(escenario.facturaId),
        movimientos: await movimientosDe(escenario.pedidoId),
      };

      const respuesta = await resolver(id, { estado: despues }).expect(409);

      expect(mensaje(respuesta)).toBe(`La devolución ya fue ${primero} y no se puede cambiar`);
      expect(await leerDevolucion(id)).toEqual(antes.devolucion);
      expect(await leerFactura(escenario.facturaId)).toEqual(antes.factura);
      expect(await movimientosDe(escenario.pedidoId)).toEqual(antes.movimientos);
    });
  });

  describe('saldo de la factura', function () {
    it('aprobar resta el crédito del saldo y las aprobaciones se acumulan', async function () {
      const escenario = await crearEscenario();
      const simple = await crearDevolucion(escenario.detalleSimple, 3);
      const azul = await crearDevolucion(escenario.detalleAzul, 1);

      await resolver(simple, { estado: 'aprobada' }).expect(200);
      expect(Number((await leerFactura(escenario.facturaId)).saldo)).toBe(
        TOTAL - 3 * PRECIO_SIMPLE,
      );
      await resolver(azul, { estado: 'aprobada' }).expect(200);

      const factura = await leerFactura(escenario.facturaId);
      expect(Number(factura.saldo)).toBe(TOTAL - 3 * PRECIO_SIMPLE - PRECIO_AZUL);
      expect(factura.estado).toBe('pendiente');
      expect(Number(factura.total)).toBe(TOTAL);
    });

    it('si el crédito supera el saldo responde 409 sin cambios', async function () {
      const escenario = await crearEscenario({ saldo: 2 * PRECIO_AZUL - 1 });
      const id = await crearDevolucion(escenario.detalleAzul, 2);
      const variante = await leerVariante(varianteAzul);

      const respuesta = await resolver(id, { estado: 'aprobada' }).expect(409);

      expect(mensaje(respuesta)).toMatch(
        /^El crédito de .*44\.000 supera el saldo de la factura \(.*43\.999\)$/,
      );
      await sinCambios(escenario, id);
      expect(Number((await leerFactura(escenario.facturaId)).saldo)).toBe(2 * PRECIO_AZUL - 1);
      expect(await leerVariante(varianteAzul)).toEqual(variante);
    });

    it('si el crédito iguala el saldo la factura queda en cero y pagada', async function () {
      const escenario = await crearEscenario({ saldo: 2 * PRECIO_AZUL });
      const id = await crearDevolucion(escenario.detalleAzul, 2);

      await resolver(id, { estado: 'aprobada' }).expect(200);

      const factura = await leerFactura(escenario.facturaId);
      expect(Number(factura.saldo)).toBe(0);
      expect(factura.estado).toBe('pagada');
    });

    it.each([['anulada'], ['ninguna']] as const)(
      'con factura %s aprobar responde 409 sin cambios y rechazar sí se permite',
      async function (factura) {
        const escenario = await crearEscenario({ factura });
        const aprobar = await crearDevolucion(escenario.detalleSimple);
        const rechazar = await crearDevolucion(escenario.detalleAzul);

        const respuesta = await resolver(aprobar, { estado: 'aprobada' }).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_SIN_FACTURA);
        await sinCambios({ ...escenario, facturaId: null }, aprobar);
        await resolver(rechazar, { estado: 'rechazada' }).expect(200);
        expect((await leerDevolucion(rechazar)).estado).toBe('rechazada');
      },
    );
  });

  describe('inventario', function () {
    it('registra el retorno y su merma con el mismo pedido sin cambiar el stock vendible ni el costo', async function () {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleAzul, 2);
      const antes = await leerVariante(varianteAzul);

      await resolver(id, { estado: 'aprobada' }).expect(200);

      expect(await leerVariante(varianteAzul)).toEqual(antes);
      const movimientos = await movimientosDe(escenario.pedidoId);
      expect(
        movimientos.map(function (movimiento) {
          return {
            varianteId: movimiento.varianteId,
            tipo: movimiento.tipo,
            cantidad: movimiento.cantidad,
            stockResultante: movimiento.stockResultante,
            costoUnitario: Number(movimiento.costoUnitario),
            usuarioId: movimiento.usuarioId,
            origen: movimiento.origen,
          };
        }),
      ).toEqual([
        {
          varianteId: varianteAzul,
          tipo: 'devolucion',
          cantidad: 2,
          stockResultante: antes.stockActual + 2,
          costoUnitario: Number(antes.costoPromedio),
          usuarioId: idEncargada,
          origen: 'persona',
        },
        {
          varianteId: varianteAzul,
          tipo: 'merma',
          cantidad: -2,
          stockResultante: antes.stockActual,
          costoUnitario: Number(antes.costoPromedio),
          usuarioId: idEncargada,
          origen: 'persona',
        },
      ]);
      for (const movimiento of movimientos) {
        expect(movimiento.motivo).toContain(`#${id}`);
      }
    });
  });

  describe('artículos inactivos', function () {
    function movimientoOrdinario(ruta: 'entradas' | 'salidas', varianteId: number, extra = {}) {
      const linea =
        ruta === 'entradas'
          ? { varianteId, cantidad: 1, costoUnitario: 1000, ...extra }
          : { varianteId, cantidad: 1, ...extra };
      return request(app.getHttpServer())
        .post(`/api/inventario/movimientos/${ruta}`)
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .send(ruta === 'entradas' ? { lineas: [linea] } : { lineas: [linea], motivo: 'Daño' });
    }

    it.each([
      ['el producto inactivo', 'producto'],
      ['la variante inactiva', 'variante'],
    ] as const)(
      'aprueba con %s registrando devolución y merma, y los movimientos ordinarios siguen rechazados',
      async function (_caso, articulo) {
        const escenario = await crearEscenario();
        const id = await crearDevolucion(escenario.detalleAzul, 2);
        const variante = await prisma.variante.findUniqueOrThrow({
          where: { id: varianteAzul },
          include: { producto: true },
        });
        const mensajeInactivo =
          articulo === 'producto'
            ? `El producto ${variante.producto.nombre} está inactivo`
            : `La variante ${variante.nombre} del producto ${variante.producto.nombre} está inactiva`;
        if (articulo === 'producto') {
          await prisma.producto.update({
            where: { id: variante.productoId },
            data: { activo: false },
          });
        } else {
          await prisma.variante.update({ where: { id: varianteAzul }, data: { activo: false } });
        }
        try {
          const antes = await leerVariante(varianteAzul);

          const respuesta = await resolver(id, { estado: 'aprobada' }).expect(200);

          expect(respuesta.body).toMatchObject({
            estado: 'aprobada',
            montoCredito: 2 * PRECIO_AZUL,
          });
          expect(Number((await leerFactura(escenario.facturaId)).saldo)).toBe(
            TOTAL - 2 * PRECIO_AZUL,
          );
          expect(
            (await movimientosDe(escenario.pedidoId)).map(function (movimiento) {
              return [movimiento.tipo, movimiento.cantidad, movimiento.stockResultante];
            }),
          ).toEqual([
            ['devolucion', 2, antes.stockActual + 2],
            ['merma', -2, antes.stockActual],
          ]);
          expect(await leerVariante(varianteAzul)).toEqual(antes);

          for (const ruta of ['entradas', 'salidas'] as const) {
            const ordinario = await movimientoOrdinario(ruta, varianteAzul).expect(400);
            expect(mensaje(ordinario)).toBe(mensajeInactivo);
            await movimientoOrdinario(ruta, varianteAzul, { permitirInactiva: true }).expect(400);
          }
          expect(await leerVariante(varianteAzul)).toEqual(antes);
        } finally {
          await prisma.producto.update({
            where: { id: variante.productoId },
            data: { activo: true },
          });
          await prisma.variante.update({ where: { id: varianteAzul }, data: { activo: true } });
        }
      },
    );
  });

  describe('concurrencia', function () {
    it('aprobaciones simultáneas de la misma devolución aplican el crédito y los movimientos una sola vez', async function () {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleSimple, 2);
      const antes = await leerVariante(varianteSimple);

      const respuestas = await Promise.all(
        Array.from({ length: 6 }, function () {
          return resolver(id, { estado: 'aprobada' });
        }),
      );

      expect(
        respuestas.map(function (respuesta) {
          return respuesta.status;
        }),
      ).toEqual([200, 200, 200, 200, 200, 200]);
      expect(Number((await leerFactura(escenario.facturaId)).saldo)).toBe(
        TOTAL - 2 * PRECIO_SIMPLE,
      );
      expect(await movimientosDe(escenario.pedidoId)).toHaveLength(2);
      expect(await leerVariante(varianteSimple)).toEqual(antes);
      const resoluciones = new Set(
        respuestas.map(function (respuesta) {
          return (respuesta.body as DetalleDevolucion).resolucion?.fecha;
        }),
      );
      expect(resoluciones.size).toBe(1);
    });

    it('aprobar y rechazar a la vez deja una sola resolución coherente', async function () {
      const escenario = await crearEscenario();
      const id = await crearDevolucion(escenario.detalleAzul, 1);

      const [aprobar, rechazar] = await Promise.all([
        resolver(id, { estado: 'aprobada' }),
        resolver(id, { estado: 'rechazada' }),
      ]);

      expect([aprobar.status, rechazar.status].sort()).toEqual([200, 409]);
      const final = await leerDevolucion(id);
      const movimientos = await movimientosDe(escenario.pedidoId);
      const saldo = Number((await leerFactura(escenario.facturaId)).saldo);
      if (final.estado === 'aprobada') {
        expect(aprobar.status).toBe(200);
        expect(saldo).toBe(TOTAL - PRECIO_AZUL);
        expect(movimientos).toHaveLength(2);
      } else {
        expect(final.estado).toBe('rechazada');
        expect(rechazar.status).toBe(200);
        expect(saldo).toBe(TOTAL);
        expect(movimientos).toHaveLength(0);
      }
    });

    it('dos devoluciones cuyo crédito conjunto supera el saldo: solo una se aprueba', async function () {
      const escenario = await crearEscenario({ saldo: 30000 });
      const primera = await crearDevolucion(escenario.detalleAzul, 1);
      const segunda = await crearDevolucion(escenario.detalleSimple, 1);
      const tercera = await crearDevolucion(escenario.detalleSimple, 1);

      const respuestas = await Promise.all([
        resolver(primera, { estado: 'aprobada' }),
        resolver(segunda, { estado: 'aprobada' }),
        resolver(tercera, { estado: 'aprobada' }),
      ]);

      const factura = await leerFactura(escenario.facturaId);
      const aprobadas = await prisma.devolucion.findMany({
        where: { id: { in: [primera, segunda, tercera] }, estado: 'aprobada' },
      });
      const creditos = aprobadas.reduce(function (suma, devolucion) {
        return suma + Number(devolucion.montoCredito);
      }, 0);
      expect(Number(factura.saldo)).toBe(30000 - creditos);
      expect(Number(factura.saldo)).toBeGreaterThanOrEqual(0);
      expect(
        respuestas.filter(function (respuesta) {
          return respuesta.status === 200;
        }),
      ).toHaveLength(aprobadas.length);
      expect(
        respuestas.filter(function (respuesta) {
          return respuesta.status === 409;
        }),
      ).toHaveLength(3 - aprobadas.length);
      expect(aprobadas.length).toBeGreaterThanOrEqual(1);
      expect(aprobadas.length).toBeLessThan(3);
      expect(await movimientosDe(escenario.pedidoId)).toHaveLength(2 * aprobadas.length);
    });
  });
});
