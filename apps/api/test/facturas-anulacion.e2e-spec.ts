import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  DetalleFacturaInterna,
  DetallePedidoEmpleado,
  FacturaEmpleado,
  PaginaFacturas,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { limpiarExcepciones } from './excepciones-prueba';
import { clavesConCosto } from './detector-claves';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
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
const CONTRASENA_PRUEBA = 'clave-anulacion-1';
const PREFIJO_TELEFONO = '3990006';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_AVANZADO = 'No se puede anular la factura: el pedido ya fue empacado o despachado';

interface Variante {
  id: number;
  precio: number;
  stockActual: number;
  stockReservado: number;
}

interface Creada {
  numero: number;
  pedidoId: number;
  numeroPedido: number;
}

describe('Anulación de facturas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let escoba: Variante;
  let toalla: Variante;
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  function anular(
    numero: number | string,
    cuerpo: object = { motivo: 'Cliente desistió' },
    token = tokenEncargada,
  ) {
    return como(token, 'post', `/api/ventas/facturas/${numero}/anular`).send(cuerpo);
  }

  async function leerVariante(codigo: string): Promise<Variante> {
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo }, activo: true },
      orderBy: { id: 'asc' },
    });
    const vigente = await prisma.precio.findFirstOrThrow({
      where: { producto: { codigo }, vigenteDesde: { lte: new Date() } },
      orderBy: { vigenteDesde: 'desc' },
    });
    return {
      id: variante.id,
      precio: Number(vigente.precio),
      stockActual: variante.stockActual,
      stockReservado: variante.stockReservado,
    };
  }

  async function reservado(id: number) {
    return (await prisma.variante.findUniqueOrThrow({ where: { id } })).stockReservado;
  }

  async function marcarLineasEmpacadas(pedidoId: number) {
    const empacador = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000002'),
    });
    await prisma.pedidoDetalle.updateMany({
      where: { pedidoId },
      data: { empacada: true, empacadaPorId: empacador.id, fechaEmpacada: new Date() },
    });
  }

  async function crearFactura(): Promise<Creada> {
    const creado = await como(tokenEncargada, 'post', '/api/ventas/pedidos/por-cliente')
      .send({
        clienteId: idCliente,
        lineas: [
          { varianteId: escoba.id, cantidad: 2, precioEsperado: escoba.precio },
          { varianteId: toalla.id, cantidad: 1, precioEsperado: toalla.precio },
        ],
        claveIdempotencia: randomUUID(),
      })
      .expect(201);
    const { id, numero } = creado.body as { id: number; numero: number };
    idsPedidos.add(id);
    const detalle = await como(tokenEncargada, 'get', `/api/ventas/pedidos/${numero}`).expect(200);
    const factura = await como(tokenEncargada, 'post', `/api/ventas/pedidos/${numero}/facturar`)
      .send({
        formaPago: 'contado',
        versionEsperada: (detalle.body as DetallePedidoEmpleado).version,
      })
      .expect(201);
    return { numero: (factura.body as FacturaEmpleado).numero, pedidoId: id, numeroPedido: numero };
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Anulación e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  async function ajustar(usuarioId: number, permiso: string, tipo: 'concedido' | 'quitado') {
    await ajustarPermisosDePrueba({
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
    escoba = await leerVariante('P-001');
    toalla = await leerVariante('P-007');
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    const facturas = await prisma.factura.findMany({ where: { pedidoId: { in: ids } } });
    await limpiarExcepciones();
    await prisma.pago.deleteMany({
      where: {
        facturaId: {
          in: facturas.map(function (factura) {
            return factura.id;
          }),
        },
      },
    });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    for (const variante of [escoba, toalla]) {
      await prisma.variante.update({
        where: { id: variante.id },
        data: { stockActual: variante.stockActual, stockReservado: variante.stockReservado },
      });
    }
  });

  afterAll(async function () {
    await limpiarUsuarios();
    await app.close();
  });

  describe('validación', function () {
    it.each([
      ['sin motivo', {}],
      ['con motivo vacío', { motivo: '   ' }],
      ['con motivo corto', { motivo: 'ab' }],
      ['con motivo largo', { motivo: 'a'.repeat(301) }],
      ['con motivo que no es texto', { motivo: 123 }],
      ['con campos extra', { motivo: 'Motivo válido', forzar: true }],
    ])('rechaza el cuerpo %s con 400 sin anular', async function (_caso, cuerpo) {
      const creada = await crearFactura();

      await anular(creada.numero, cuerpo).expect(400);

      expect(
        (
          await prisma.factura.findUniqueOrThrow({
            where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
          })
        ).estado,
      ).toBe('pendiente');
    });

    it.each(['abc', '1.5', '2e3'])('el número inválido %s responde 400', async function (numero) {
      const respuesta = await anular(numero).expect(400);

      expect(JSON.stringify(respuesta.body)).toContain(
        'El número de factura debe ser un número entero',
      );
    });

    it('una factura inexistente responde 404', async function () {
      const respuesta = await anular(99999999).expect(404);

      expect((respuesta.body as { message: string }).message).toBe('La factura no existe');
    });
  });

  describe('transición', function () {
    it('anula la factura, cancela el pedido con motivo, usuario y fecha y libera las reservas', async function () {
      const creada = await crearFactura();
      expect(await reservado(escoba.id)).toBe(escoba.stockReservado + 2);
      const antes = Date.now();

      const respuesta = await anular(creada.numero, { motivo: '  Cliente desistió  ' }).expect(200);

      const cuerpo = respuesta.body as DetalleFacturaInterna;
      expect(cuerpo).toMatchObject({
        numero: creada.numero,
        estado: 'anulada',
        pedido: { numero: creada.numeroPedido, estado: 'cancelado' },
      });
      expect(clavesConCosto(cuerpo)).toEqual([]);
      const pedido = await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } });
      expect(pedido).toMatchObject({
        estado: 'cancelado',
        motivoCancelacion: 'Cliente desistió',
        canceladoPorId: idEncargada,
      });
      expect(pedido.fechaCancelacion?.getTime()).toBeGreaterThanOrEqual(antes - 1000);
      expect(await reservado(escoba.id)).toBe(escoba.stockReservado);
      expect(await reservado(toalla.id)).toBe(toalla.stockReservado);
      const escobaBd = await prisma.variante.findUniqueOrThrow({ where: { id: escoba.id } });
      expect(escobaBd.stockActual).toBe(escoba.stockActual);
    });

    async function estadoCompleto(creada: Creada) {
      const factura = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
      });
      return {
        factura,
        pedido: await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } }),
        reservas: [await reservado(escoba.id), await reservado(toalla.id)],
        pagos: await prisma.pago.findMany({
          where: { facturaId: factura.id },
          orderBy: { id: 'asc' },
        }),
        excepciones: await prisma.excepcionPago.count({ where: { facturaId: factura.id } }),
      };
    }

    it.each([
      ['un pago en efectivo confirmado', [{ medio: 'efectivo' as const, confirmado: true }]],
      ['una transferencia pendiente', [{ medio: 'transferencia' as const, confirmado: false }]],
      [
        'dos pagos',
        [
          { medio: 'efectivo' as const, confirmado: true },
          { medio: 'transferencia' as const, confirmado: false },
        ],
      ],
    ])(
      'con %s responde 409 y no cambia factura, pedido, reservas ni pagos, ni abre excepciones',
      async function (_caso, pagos) {
        const creada = await crearFactura();
        const factura = await prisma.factura.findUniqueOrThrow({
          where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
        });
        for (const pago of pagos) {
          await prisma.pago.create({
            data: {
              empresaId: EMPRESA_INICIAL_ID,
              facturaId: factura.id,
              monto: 1000,
              medio: pago.medio,
              recibidoPorId: idEncargada,
              confirmado: pago.confirmado,
              confirmadoPorId: pago.confirmado ? idEncargada : null,
            },
          });
        }
        const antes = await estadoCompleto(creada);

        const respuesta = await anular(creada.numero).expect(409);

        const registrados =
          pagos.length === 1 ? '1 pago registrado' : `${pagos.length} pagos registrados`;
        expect((respuesta.body as { message: string }).message).toBe(
          `No se puede anular la factura #${creada.numero} porque tiene ${registrados}. La anulación de facturas con pagos aún no está disponible.`,
        );
        expect(await estadoCompleto(creada)).toEqual(antes);
        expect(antes.excepciones).toBe(0);
        expect(antes.reservas).toEqual([escoba.stockReservado + 2, toalla.stockReservado + 1]);
      },
    );

    it('un reintento sobre una factura ya anulada con pagos responde 200 como hasta ahora', async function () {
      const creada = await crearFactura();
      await anular(creada.numero).expect(200);
      const factura = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
      });
      await prisma.pago.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          facturaId: factura.id,
          monto: 1000,
          medio: 'transferencia',
          recibidoPorId: idEncargada,
        },
      });
      const antes = await estadoCompleto(creada);

      const reintento = await anular(creada.numero, { motivo: 'Otro motivo' }).expect(200);

      expect(reintento.body).toMatchObject({
        numero: creada.numero,
        estado: 'anulada',
        excepcionesAbiertas: 0,
      });
      expect(await estadoCompleto(creada)).toEqual(antes);
    });

    it('la factura anulada sale del listado principal y aparece en el de anuladas', async function () {
      const creada = await crearFactura();

      await anular(creada.numero).expect(200);

      const principal = await como(tokenEncargada, 'get', '/api/ventas/facturas?porPagina=50');
      const anuladas = await como(
        tokenEncargada,
        'get',
        '/api/ventas/facturas?estado=anulada&porPagina=50',
      );
      function numeros(cuerpo: unknown) {
        return (cuerpo as PaginaFacturas).facturas.map(function (factura) {
          return factura.numero;
        });
      }
      expect(numeros(principal.body)).not.toContain(creada.numero);
      expect(numeros(anuladas.body)).toContain(creada.numero);
    });

    it('un reintento responde 200 sin reemplazar el motivo ni liberar dos veces', async function () {
      const creada = await crearFactura();
      await anular(creada.numero, { motivo: 'Primer motivo' }).expect(200);
      const pedido = await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } });

      const reintento = await anular(
        creada.numero,
        { motivo: 'Segundo motivo' },
        tokenDueno,
      ).expect(200);

      expect((reintento.body as DetalleFacturaInterna).estado).toBe('anulada');
      expect(await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } })).toEqual(
        pedido,
      );
      expect(await reservado(escoba.id)).toBe(escoba.stockReservado);
    });

    it('rechaza con 409 un pedido empacado sin cambiar nada', async function () {
      const creada = await crearFactura();
      await marcarLineasEmpacadas(creada.pedidoId);
      await como(
        tokenEmpacador,
        'post',
        `/api/ventas/empaque/pedidos/${creada.numeroPedido}/empacar`,
      ).expect(200);

      const respuesta = await anular(creada.numero).expect(409);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_AVANZADO);
      expect(
        (
          await prisma.factura.findUniqueOrThrow({
            where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
          })
        ).estado,
      ).toBe('pendiente');
      expect(
        (await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } })).estado,
      ).toBe('empacado');
      expect(await reservado(escoba.id)).toBe(escoba.stockReservado + 2);
    });

    it.each(['en_reparto', 'entregado'] as const)(
      'rechaza con 409 un pedido %s',
      async function (estado) {
        const creada = await crearFactura();
        await prisma.pedido.update({ where: { id: creada.pedidoId }, data: { estado } });

        const respuesta = await anular(creada.numero).expect(409);

        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_AVANZADO);
        expect(
          (
            await prisma.factura.findUniqueOrThrow({
              where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
            })
          ).estado,
        ).toBe('pendiente');
      },
    );
  });

  describe('concurrencia', function () {
    it('dos anulaciones simultáneas responden igual y liberan la reserva una sola vez', async function () {
      for (let ronda = 0; ronda < 3; ronda++) {
        const creada = await crearFactura();

        const respuestas = await Promise.all([
          anular(creada.numero, { motivo: 'Motivo A' }),
          anular(creada.numero, { motivo: 'Motivo B' }, tokenDueno),
        ]);

        for (const respuesta of respuestas) {
          expect(respuesta.status).toBe(200);
          expect((respuesta.body as DetalleFacturaInterna).estado).toBe('anulada');
        }
        expect(await reservado(escoba.id)).toBe(escoba.stockReservado);
        expect(await reservado(toalla.id)).toBe(toalla.stockReservado);
        const pedido = await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } });
        expect(['Motivo A', 'Motivo B']).toContain(pedido.motivoCancelacion);
      }
    });

    it('anular y empacar a la vez deja un estado coherente', async function () {
      for (let ronda = 0; ronda < 4; ronda++) {
        const creada = await crearFactura();
        await marcarLineasEmpacadas(creada.pedidoId);

        const [anulacion, empaque] = await Promise.all([
          anular(creada.numero),
          como(
            tokenEmpacador,
            'post',
            `/api/ventas/empaque/pedidos/${creada.numeroPedido}/empacar`,
          ),
        ]);

        const factura = await prisma.factura.findUniqueOrThrow({
          where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
        });
        const pedido = await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } });
        if (anulacion.status === 200) {
          expect(empaque.status).toBe(409);
          expect(factura.estado).toBe('anulada');
          expect(pedido).toMatchObject({ estado: 'cancelado', empacadorId: null });
          expect(await reservado(escoba.id)).toBe(escoba.stockReservado);
        } else {
          expect(anulacion.status).toBe(409);
          expect(empaque.status).toBe(200);
          expect(factura.estado).toBe('pendiente');
          expect(pedido.estado).toBe('empacado');
          expect(await reservado(escoba.id)).toBe(escoba.stockReservado + 2);
        }
        await prisma.variante.update({
          where: { id: escoba.id },
          data: { stockReservado: escoba.stockReservado },
        });
        await prisma.variante.update({
          where: { id: toalla.id },
          data: { stockReservado: toalla.stockReservado },
        });
      }
    });
  });

  describe('permisos', function () {
    it('la encargada y el dueño pueden anular', async function () {
      for (const token of [tokenEncargada, tokenDueno]) {
        const creada = await crearFactura();
        await anular(creada.numero, { motivo: 'Motivo válido' }, token).expect(200);
      }
    });

    it('el desarrollador recibe 403 sin anular (D156)', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');
      const creada = await crearFactura();

      await anular(creada.numero, { motivo: 'Motivo válido' }, desarrollador.token).expect(403);

      expect(
        (
          await prisma.factura.findUniqueOrThrow({
            where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
          })
        ).estado,
      ).toBe('pendiente');
    });

    it.each([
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
    ])('el %s recibe 403 sin anular', async function (_rol, token) {
      const creada = await crearFactura();

      const respuesta = await anular(creada.numero, { motivo: 'Motivo válido' }, token()).expect(
        403,
      );

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(
        (
          await prisma.factura.findUniqueOrThrow({
            where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
          })
        ).estado,
      ).toBe('pendiente');
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer())
        .post('/api/ventas/facturas/1/anular')
        .send({ motivo: 'Motivo válido' })
        .expect(401);
    });

    it('quien tiene facturas.anular puede anular aunque no tenga facturas.ver', async function () {
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      await ajustar(empacador.id, 'facturas.anular', 'concedido');
      const creada = await crearFactura();

      await como(empacador.token, 'get', `/api/ventas/facturas/${creada.numero}`).expect(403);
      await como(empacador.token, 'get', '/api/ventas/facturas').expect(403);
      await anular(creada.numero, { motivo: 'Motivo válido' }, empacador.token).expect(200);

      expect(
        (await prisma.pedido.findUniqueOrThrow({ where: { id: creada.pedidoId } })).canceladoPorId,
      ).toBe(empacador.id);
    });

    it('sin facturas.anular no puede anular aunque tenga facturas.ver', async function () {
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await ajustar(encargada.id, 'facturas.anular', 'quitado');
      const creada = await crearFactura();

      await como(encargada.token, 'get', `/api/ventas/facturas/${creada.numero}`).expect(200);
      await anular(creada.numero, { motivo: 'Motivo válido' }, encargada.token).expect(403);
    });
  });
});
