import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoDevolucion,
  EstadoPedido,
  PaginaPedidosParaDevolucion,
  PedidoParaDevolucion,
  Permiso,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { buscarClaves, clavesConCosto } from './detector-claves';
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
const CONTRASENA_PRUEBA = 'clave-buscar-pedido-1';
const PREFIJO_TELEFONO = '3990014';
const PREFIJO_CLIENTE = '3990015';
const NOMBRE = 'Zeta Búsqueda';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_NO_ENTREGADO = 'Solo se pueden registrar devoluciones de pedidos entregados';
const VENDIDAS_SIMPLE = 4;
const VENDIDAS_AZUL = 3;
const COSTO_SIMPLE = '5432.10';
const COSTO_AZUL = '14321.09';

interface Escenario {
  pedidoId: number;
  numero: number;
  detalleSimple: number;
  detalleAzul: number;
}

describe('Buscar pedido para devolución (e2e)', function () {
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

  function buscar(numero: number | string, token = tokenEncargada) {
    return request(app.getHttpServer())
      .get(`/api/ventas/devoluciones/pedidos/${numero}`)
      .set('Authorization', `Bearer ${token}`);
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
        fechaEntrega: estado === 'entregado' ? new Date('2026-11-10T15:00:00.000Z') : null,
        detalles: {
          create: [
            {
              varianteId: varianteSimple,
              cantidad: VENDIDAS_SIMPLE,
              precioUnitario: 9900,
              costoUnitario: COSTO_SIMPLE,
            },
            {
              varianteId: varianteAzul,
              cantidad: VENDIDAS_AZUL,
              precioUnitario: 22000,
              costoUnitario: COSTO_AZUL,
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

  function crearDevolucion(pedidoDetalleId: number, cantidad: number, estado: EstadoDevolucion) {
    const resuelta = estado !== 'pendiente';
    return prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId,
        cantidad,
        motivo: 'Llegó dañado',
        estado,
        resueltoPorId: resuelta ? idEncargada : null,
        fechaResolucion: resuelta ? new Date() : null,
      },
    });
  }

  async function obtener(numero: number, token = tokenEncargada) {
    return (await buscar(numero, token).expect(200)).body as PedidoParaDevolucion;
  }

  function disponibles(pedido: PedidoParaDevolucion) {
    return pedido.lineas.map(function (linea) {
      return [linea.pedidoDetalleId, linea.cantidadVendida, linea.cantidadDisponible];
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Buscar pedido e2e ${sufijo}`,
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
    await prisma.cliente.deleteMany({ where: { telefono: { startsWith: PREFIJO_CLIENTE } } });
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('respuesta mínima', function () {
    it('devuelve número, fechas, cliente y líneas con lo vendido y lo disponible', async function () {
      const escenario = await crearEscenario();
      const fila = await prisma.pedido.findUniqueOrThrow({ where: { id: escenario.pedidoId } });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const azul = await prisma.variante.findUniqueOrThrow({ where: { id: varianteAzul } });

      await expect(obtener(escenario.numero)).resolves.toEqual({
        numero: escenario.numero,
        fecha: fila.creadoEn.toISOString(),
        fechaEntrega: '2026-11-10T15:00:00.000Z',
        cliente: { id: idCliente, nombre: cliente.nombre },
        lineas: [
          {
            pedidoDetalleId: escenario.detalleSimple,
            varianteId: varianteSimple,
            codigo: 'P-001',
            nombre: expect.any(String) as string,
            variante: null,
            codigoVariante: null,
            cantidadVendida: VENDIDAS_SIMPLE,
            cantidadDisponible: VENDIDAS_SIMPLE,
          },
          {
            pedidoDetalleId: escenario.detalleAzul,
            varianteId: varianteAzul,
            codigo: 'P-007',
            nombre: 'Toalla de baño',
            variante: 'Azul',
            codigoVariante: azul.codigo,
            cantidadVendida: VENDIDAS_AZUL,
            cantidadDisponible: VENDIDAS_AZUL,
          },
        ],
      });
    });

    it('no expone costos, precios, contacto ni datos internos del pedido', async function () {
      const escenario = await crearEscenario();
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });

      const respuesta = await buscar(escenario.numero).expect(200);

      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /precio|total|subtotal|telefono|direccion|creadoPor|estado|nota|version|factura|clave/i,
        ),
      ).toEqual([]);
      expect(Object.keys(respuesta.body as object).sort()).toEqual([
        'cliente',
        'fecha',
        'fechaEntrega',
        'lineas',
        'numero',
      ]);
      expect(respuesta.text).not.toContain(COSTO_SIMPLE);
      expect(respuesta.text).not.toContain(COSTO_AZUL);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
    });

    it('es de solo lectura', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleSimple, 1, 'pendiente');
      const antes = {
        pedido: await prisma.pedido.findUniqueOrThrow({
          where: { id: escenario.pedidoId },
          include: { detalles: { include: { devoluciones: true } } },
        }),
        movimientos: await prisma.movimientoInventario.count(),
      };

      await buscar(escenario.numero).expect(200);

      expect(
        await prisma.pedido.findUniqueOrThrow({
          where: { id: escenario.pedidoId },
          include: { detalles: { include: { devoluciones: true } } },
        }),
      ).toEqual(antes.pedido);
      expect(await prisma.movimientoInventario.count()).toBe(antes.movimientos);
      await request(app.getHttpServer())
        .post(`/api/ventas/devoluciones/pedidos/${escenario.numero}`)
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .send({})
        .expect(404);
    });
  });

  describe('cálculo de cantidades', function () {
    it('descuenta las pendientes y aprobadas, pero no las rechazadas', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleSimple, 1, 'pendiente');
      await crearDevolucion(escenario.detalleSimple, 2, 'aprobada');
      await crearDevolucion(escenario.detalleSimple, 3, 'rechazada');
      await crearDevolucion(escenario.detalleAzul, 3, 'rechazada');

      expect(disponibles(await obtener(escenario.numero))).toEqual([
        [escenario.detalleSimple, VENDIDAS_SIMPLE, 1],
        [escenario.detalleAzul, VENDIDAS_AZUL, VENDIDAS_AZUL],
      ]);
    });

    it('una línea ya comprometida por completo queda en cero', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleAzul, 2, 'pendiente');
      await crearDevolucion(escenario.detalleAzul, 1, 'aprobada');

      expect(disponibles(await obtener(escenario.numero))).toEqual([
        [escenario.detalleSimple, VENDIDAS_SIMPLE, VENDIDAS_SIMPLE],
        [escenario.detalleAzul, VENDIDAS_AZUL, 0],
      ]);
    });

    it('no mezcla devoluciones de otros pedidos', async function () {
      const escenario = await crearEscenario();
      const otro = await crearEscenario();
      await crearDevolucion(otro.detalleSimple, 4, 'pendiente');

      expect(disponibles(await obtener(escenario.numero))).toEqual([
        [escenario.detalleSimple, VENDIDAS_SIMPLE, VENDIDAS_SIMPLE],
        [escenario.detalleAzul, VENDIDAS_AZUL, VENDIDAS_AZUL],
      ]);
    });

    it('coincide con el límite del registro: lo disponible se registra y una unidad más no', async function () {
      const escenario = await crearEscenario();
      await crearDevolucion(escenario.detalleSimple, 1, 'aprobada');
      const [simple] = (await obtener(escenario.numero)).lineas;

      const registrar = function (cantidad: number) {
        return request(app.getHttpServer())
          .post(`/api/ventas/pedidos/${escenario.numero}/devoluciones`)
          .set('Authorization', `Bearer ${tokenEncargada}`)
          .send({ pedidoDetalleId: simple.pedidoDetalleId, cantidad, motivo: 'Llegó dañado' });
      };
      await registrar(simple.cantidadDisponible + 1).expect(409);
      await registrar(simple.cantidadDisponible).expect(201);

      expect(disponibles(await obtener(escenario.numero))[0]).toEqual([
        escenario.detalleSimple,
        VENDIDAS_SIMPLE,
        0,
      ]);
    });
  });

  describe('estado del pedido', function () {
    it.each(['pendiente', 'facturado', 'empacado', 'en_reparto', 'cancelado'] as const)(
      'un pedido %s responde 409',
      async function (estado) {
        const escenario = await crearEscenario(estado);

        const respuesta = await buscar(escenario.numero).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_ENTREGADO);
        expect(respuesta.text).not.toContain('pedidoDetalleId');
      },
    );

    it.each([99999999, 2147483648])(
      'el pedido inexistente %s responde 404',
      async function (numero) {
        const respuesta = await buscar(numero).expect(404);

        expect(mensaje(respuesta)).toBe('El pedido no existe');
      },
    );

    it.each(['abc', '1.5', '2e3'])('el número %s responde 400', async function (numero) {
      await buscar(numero).expect(400);
    });
  });

  describe('permisos', function () {
    it('la encargada y el desarrollador acceden', async function () {
      const escenario = await crearEscenario();
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await obtener(escenario.numero, tokenEncargada);
      await obtener(escenario.numero, desarrollador.token);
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
    ])('el %s sin devoluciones.gestionar recibe 403', async function (_rol, token) {
      const escenario = await crearEscenario();

      const respuesta = await buscar(escenario.numero, token()).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('pedidoDetalleId');
    });

    it('sin sesión responde 401', async function () {
      const escenario = await crearEscenario();

      await request(app.getHttpServer())
        .get(`/api/ventas/devoluciones/pedidos/${escenario.numero}`)
        .expect(401);
    });

    it('basta devoluciones.gestionar aunque no tenga ningún permiso de pedidos', async function () {
      const escenario = await crearEscenario();
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const distribuidor = await crearUsuarioPrueba('003', 'distribuidor');
      await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(distribuidor.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(distribuidor.id, 'pedidos.ver_propios', 'quitado');

      await obtener(escenario.numero, empacador.token);
      await obtener(escenario.numero, distribuidor.token);
    });

    it('tener permisos de pedidos sin devoluciones.gestionar no basta', async function () {
      const escenario = await crearEscenario();
      const encargada = await crearUsuarioPrueba('004', 'encargada');
      await obtener(escenario.numero, encargada.token);

      await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

      await buscar(escenario.numero, encargada.token).expect(403);
    });
  });

  describe('búsqueda por cliente', function () {
    let contadorClientes = 0;

    async function crearCliente(nombre: string) {
      contadorClientes += 1;
      return prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          nombre,
          telefono: `${PREFIJO_CLIENTE}${String(contadorClientes).padStart(3, '0')}`,
          direccion: 'Calle reservada 99',
        },
      });
    }

    async function crearPedidoDe(
      clienteId: number,
      estado: EstadoPedido = 'entregado',
      fechaEntrega: Date | null = new Date('2026-11-10T15:00:00.000Z'),
    ) {
      const pedido = await prisma.pedido.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: await numeroPedidoNuevo(prisma),
          clienteId,
          creadoPorId: idEncargada,
          estado,
          total: 9900,
          fechaEntrega: estado === 'entregado' ? fechaEntrega : null,
          detalles: {
            create: [
              {
                varianteId: varianteSimple,
                cantidad: 1,
                precioUnitario: 9900,
                costoUnitario: COSTO_SIMPLE,
              },
            ],
          },
        },
      });
      pedidos.add(pedido.id);
      return pedido.numero;
    }

    function listar(consulta: string, token = tokenEncargada) {
      return request(app.getHttpServer())
        .get(`/api/ventas/devoluciones/pedidos${consulta}`)
        .set('Authorization', `Bearer ${token}`);
    }

    async function pagina(consulta: string, token = tokenEncargada) {
      return (await listar(consulta, token).expect(200)).body as PaginaPedidosParaDevolucion;
    }

    async function numeros(busqueda: string) {
      const resultado = await pagina(`?busqueda=${encodeURIComponent(busqueda)}&porPagina=50`);
      return resultado.pedidos.map(function (pedido) {
        return pedido.numero;
      });
    }

    describe('búsqueda', function () {
      it('coincide por parte del nombre sin distinguir mayúsculas y recortando espacios', async function () {
        const norte = await crearCliente(`${NOMBRE} Norte`);
        const sur = await crearCliente(`${NOMBRE} Sur`);
        const delNorte = await crearPedidoDe(norte.id);
        const delSur = await crearPedidoDe(sur.id);

        await expect(numeros('  zeta búsqueda no  ')).resolves.toEqual([delNorte]);
        await expect(numeros('BÚSQUEDA SUR')).resolves.toEqual([delSur]);
      });

      it('solo devuelve pedidos entregados', async function () {
        const cliente = await crearCliente(`${NOMBRE} Estados`);
        const entregado = await crearPedidoDe(cliente.id);
        for (const estado of [
          'pendiente',
          'facturado',
          'empacado',
          'en_reparto',
          'cancelado',
        ] as const) {
          await crearPedidoDe(cliente.id, estado);
        }

        await expect(numeros(`${NOMBRE} Estados`)).resolves.toEqual([entregado]);
      });

      it('trata % y _ como texto literal', async function () {
        const porcentaje = await crearCliente(`${NOMBRE} 100% algodón`);
        const guion = await crearCliente(`${NOMBRE} a_b`);
        await crearCliente(`${NOMBRE} sin signos`).then(function (cliente) {
          return crearPedidoDe(cliente.id);
        });
        const conPorcentaje = await crearPedidoDe(porcentaje.id);
        const conGuion = await crearPedidoDe(guion.id);

        await expect(numeros(`${NOMBRE} 100%`)).resolves.toEqual([conPorcentaje]);
        await expect(numeros(`${NOMBRE} a_b`)).resolves.toEqual([conGuion]);
        const todosPorcentaje = await pagina('?busqueda=%25&porPagina=50');
        for (const pedido of todosPorcentaje.pedidos) {
          expect(pedido.cliente.nombre).toContain('%');
        }
        const todosGuion = await pagina('?busqueda=_&porPagina=50');
        for (const pedido of todosGuion.pedidos) {
          expect(pedido.cliente.nombre).toContain('_');
        }
      });

      it('sin coincidencias devuelve una página vacía', async function () {
        await expect(pagina('?busqueda=Nombre%20inexistente%20xyz')).resolves.toEqual({
          pedidos: [],
          total: 0,
          pagina: 1,
          porPagina: 20,
          totalPaginas: 0,
        });
      });

      it('sin búsqueda o con búsqueda vacía lista pedidos entregados', async function () {
        const cliente = await crearCliente(`${NOMBRE} Todos`);
        const numero = await crearPedidoDe(cliente.id);

        for (const consulta of [
          '?porPagina=50',
          '?busqueda=&porPagina=50',
          '?busqueda=%20%20&porPagina=50',
        ]) {
          const resultado = await pagina(consulta);
          const filas = await prisma.pedido.findMany({
            where: {
              numero: {
                in: resultado.pedidos.map(function (pedido) {
                  return pedido.numero;
                }),
              },
            },
          });
          expect(resultado.total).toBe(
            await prisma.pedido.count({ where: { estado: 'entregado' } }),
          );
          for (const fila of filas) {
            expect(fila.estado).toBe('entregado');
          }
          if (resultado.total <= 50) {
            expect(
              resultado.pedidos.map(function (pedido) {
                return pedido.numero;
              }),
            ).toContain(numero);
          }
        }
      });

      it('no busca por teléfono', async function () {
        const cliente = await crearCliente(`${NOMBRE} Telefono`);
        await crearPedidoDe(cliente.id);

        await expect(numeros(cliente.telefono ?? '')).resolves.toEqual([]);
      });

      it('ordena por fecha de entrega descendente, desempata por número y deja sin fecha al final', async function () {
        const cliente = await crearCliente(`${NOMBRE} Orden`);
        const antiguo = await crearPedidoDe(
          cliente.id,
          'entregado',
          new Date('2026-10-01T15:00:00.000Z'),
        );
        const sinFecha = await crearPedidoDe(cliente.id, 'entregado', null);
        const reciente = await crearPedidoDe(
          cliente.id,
          'entregado',
          new Date('2026-11-05T15:00:00.000Z'),
        );
        const empate = await crearPedidoDe(
          cliente.id,
          'entregado',
          new Date('2026-11-05T15:00:00.000Z'),
        );

        await expect(numeros(`${NOMBRE} Orden`)).resolves.toEqual([
          empate,
          reciente,
          antiguo,
          sinFecha,
        ]);
      });
    });

    describe('privacidad', function () {
      it('solo devuelve número, fecha de entrega y cliente con id y nombre', async function () {
        const cliente = await crearCliente(`${NOMBRE} Privado`);
        const numero = await crearPedidoDe(cliente.id);

        const respuesta = await listar(
          `?busqueda=${encodeURIComponent(`${NOMBRE} Privado`)}`,
        ).expect(200);

        expect(respuesta.body).toEqual({
          pedidos: [
            {
              numero,
              fechaEntrega: '2026-11-10T15:00:00.000Z',
              cliente: { id: cliente.id, nombre: `${NOMBRE} Privado` },
            },
          ],
          total: 1,
          pagina: 1,
          porPagina: 20,
          totalPaginas: 1,
        });
        expect(clavesConCosto(respuesta.body)).toEqual([]);
        expect(
          buscarClaves(
            respuesta.body,
            /precio|total$|subtotal|telefono|direccion|estado|lineas|creadoPor/i,
          ).filter(function (clave) {
            return clave !== '.total';
          }),
        ).toEqual([]);
        expect(respuesta.text).not.toContain(cliente.telefono);
        expect(respuesta.text).not.toContain('Calle reservada');
        expect(respuesta.text).not.toContain(COSTO_SIMPLE);
        expect(respuesta.text).not.toContain('9900');
      });
    });

    describe('paginación', function () {
      it('recorre los resultados sin repetir ni saltar', async function () {
        const cliente = await crearCliente(`${NOMBRE} Paginado`);
        const creados: number[] = [];
        for (let dia = 1; dia <= 5; dia++) {
          creados.push(
            await crearPedidoDe(cliente.id, 'entregado', new Date(`2026-09-0${dia}T15:00:00.000Z`)),
          );
        }
        const busqueda = encodeURIComponent(`${NOMBRE} Paginado`);

        const lista: number[] = [];
        for (let numero = 1; numero <= 3; numero++) {
          const resultado = await pagina(`?busqueda=${busqueda}&pagina=${numero}&porPagina=2`);
          expect(resultado).toMatchObject({
            total: 5,
            pagina: numero,
            porPagina: 2,
            totalPaginas: 3,
          });
          lista.push(
            ...resultado.pedidos.map(function (pedido) {
              return pedido.numero;
            }),
          );
        }

        expect(lista).toEqual([...creados].reverse());
        await expect(pagina(`?busqueda=${busqueda}&pagina=9&porPagina=2`)).resolves.toMatchObject({
          pedidos: [],
          total: 5,
          pagina: 9,
        });
      });

      it('por defecto usa la página 1 y 20 por página, y acepta hasta 50', async function () {
        await expect(pagina('')).resolves.toMatchObject({ pagina: 1, porPagina: 20 });
        await expect(pagina('?porPagina=50')).resolves.toMatchObject({ porPagina: 50 });
      });

      it.each([
        '?porPagina=51',
        '?porPagina=0',
        '?pagina=0',
        '?pagina=1.5',
        `?busqueda=${'a'.repeat(101)}`,
        '?busqueda=a&busqueda=b',
      ])('rechaza %s con 400', async function (consulta) {
        await listar(consulta).expect(400);
      });
    });

    describe('permisos', function () {
      it('la encargada y el desarrollador acceden', async function () {
        const desarrollador = await crearUsuarioPrueba('010', 'desarrollador');

        await pagina('', tokenEncargada);
        await pagina('', desarrollador.token);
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
      ])('el %s sin devoluciones.gestionar recibe 403', async function (_rol, token) {
        const cliente = await crearCliente(`${NOMBRE} Prohibido`);
        await crearPedidoDe(cliente.id);

        const respuesta = await listar('', token()).expect(403);

        expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
        expect(respuesta.text).not.toContain(`${NOMBRE} Prohibido`);
      });

      it('sin sesión responde 401', async function () {
        await request(app.getHttpServer()).get('/api/ventas/devoluciones/pedidos').expect(401);
      });

      it('basta devoluciones.gestionar y sin él no alcanzan los permisos de pedidos', async function () {
        const empacador = await crearUsuarioPrueba('011', 'empacador');
        const encargada = await crearUsuarioPrueba('012', 'encargada');
        await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
        await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

        await pagina('', empacador.token);
        await listar('', encargada.token).expect(403);
      });
    });
  });
});
