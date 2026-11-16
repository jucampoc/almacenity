import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoPedido,
  PedidoEntrega,
  Permiso,
  RespuestaInicioSesion,
  Rol,
  TableroEntregas,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Prisma } from './../src/generated/prisma/client';
import { PrismaService } from './../src/prisma/prisma.service';
import { EntregasRepository } from './../src/ventas/entregas/entregas.repository';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-entregas-1';
const PREFIJO_TELEFONO = '3990016';
const RUTA = '/api/ventas/entregas';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const PRECIO = '9876.54';
const COSTO = '4321.98';

interface DatosPedido {
  estado: EstadoPedido;
  distribuidorId?: number | null;
  creadoEn?: Date;
  nota?: string | null;
}

describe('Consulta de entregas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idDistribuidor: number;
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

  function consultar(token = tokenDistribuidor) {
    return request(app.getHttpServer()).get(RUTA).set('Authorization', `Bearer ${token}`);
  }

  async function tablero(token = tokenDistribuidor) {
    return (await consultar(token).expect(200)).body as TableroEntregas;
  }

  function numeros(lista: PedidoEntrega[], propios: number[]) {
    return lista
      .map(function (pedido) {
        return pedido.numero;
      })
      .filter(function (numero) {
        return propios.includes(numero);
      });
  }

  async function crearPedido(datos: DatosPedido) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: datos.estado,
        distribuidorId: datos.distribuidorId ?? null,
        total: 9876.54 * 2 + 22000,
        nota: datos.nota === undefined ? null : datos.nota,
        creadoEn: datos.creadoEn,
        detalles: {
          create: [
            {
              varianteId: varianteSimple,
              cantidad: 2,
              precioUnitario: PRECIO,
              costoUnitario: COSTO,
            },
            { varianteId: varianteAzul, cantidad: 1, precioUnitario: 22000, costoUnitario: 14000 },
          ],
        },
      },
    });
    pedidos.add(pedido.id);
    return pedido;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Entregas e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function limpiar() {
    const ids = [...pedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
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
    idDistribuidor = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000003' } }))
      .id;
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
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el distribuidor y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await tablero(tokenDistribuidor);
      await tablero(desarrollador.token);
    });

    it.each([
      [
        'dueño',
        function () {
          return tokenDueno;
        },
      ],
      [
        'encargada',
        function () {
          return tokenEncargada;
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
    ])('el %s sin entregas.gestionar recibe 403 sin datos', async function (_rol, token) {
      await crearPedido({ estado: 'empacado', nota: 'Nota reservada' });

      const respuesta = await consultar(token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('Nota reservada');
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('conceder el permiso da acceso y quitarlo lo retira con el mismo token', async function () {
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      const distribuidor = await crearUsuarioPrueba('003', 'distribuidor');
      await consultar(encargada.token).expect(403);
      await consultar(distribuidor.token).expect(200);

      await ajustarPermiso(encargada.id, 'entregas.gestionar', 'concedido');
      await ajustarPermiso(distribuidor.id, 'entregas.gestionar', 'quitado');

      await consultar(encargada.token).expect(200);
      await consultar(distribuidor.token).expect(403);
    });
  });

  describe('separación entre disponibles y asignadas', function () {
    it('disponibles son los empacados sin distribuidor y asignadas los del usuario en empacado o en reparto', async function () {
      const otro = await crearUsuarioPrueba('004', 'distribuidor');
      const libre = await crearPedido({ estado: 'empacado' });
      const propioEmpacado = await crearPedido({
        estado: 'empacado',
        distribuidorId: idDistribuidor,
        creadoEn: new Date('2026-11-01T15:00:00.000Z'),
      });
      const propioEnReparto = await crearPedido({
        estado: 'en_reparto',
        distribuidorId: idDistribuidor,
        creadoEn: new Date('2026-11-02T15:00:00.000Z'),
      });
      const ajenoEmpacado = await crearPedido({ estado: 'empacado', distribuidorId: otro.id });
      const ajenoEnReparto = await crearPedido({ estado: 'en_reparto', distribuidorId: otro.id });
      const todos = [libre, propioEmpacado, propioEnReparto, ajenoEmpacado, ajenoEnReparto].map(
        function (pedido) {
          return pedido.numero;
        },
      );

      const mio = await tablero(tokenDistribuidor);
      const delOtro = await tablero(otro.token);

      expect(numeros(mio.disponibles, todos)).toEqual([libre.numero]);
      expect(numeros(mio.asignadas, todos)).toEqual([
        propioEmpacado.numero,
        propioEnReparto.numero,
      ]);
      expect(numeros(delOtro.disponibles, todos)).toEqual([libre.numero]);
      expect(numeros(delOtro.asignadas, todos)).toEqual(
        [ajenoEmpacado.numero, ajenoEnReparto.numero].sort(function (a, b) {
          return a - b;
        }),
      );
    });

    it('todas las disponibles cumplen el criterio y todas las asignadas son del usuario', async function () {
      await crearPedido({ estado: 'empacado' });
      await crearPedido({ estado: 'en_reparto', distribuidorId: idDistribuidor });

      const resultado = await tablero(tokenDistribuidor);

      const disponibles = await prisma.pedido.findMany({
        where: {
          numero: {
            in: resultado.disponibles.map(function (pedido) {
              return pedido.numero;
            }),
          },
        },
      });
      for (const pedido of disponibles) {
        expect(pedido.estado).toBe('empacado');
        expect(pedido.distribuidorId).toBeNull();
      }
      const asignadas = await prisma.pedido.findMany({
        where: {
          numero: {
            in: resultado.asignadas.map(function (pedido) {
              return pedido.numero;
            }),
          },
        },
      });
      for (const pedido of asignadas) {
        expect(pedido.distribuidorId).toBe(idDistribuidor);
        expect(['empacado', 'en_reparto']).toContain(pedido.estado);
      }
      expect(disponibles).toHaveLength(resultado.disponibles.length);
      expect(asignadas).toHaveLength(resultado.asignadas.length);
    });

    it('ordena del más antiguo al más reciente', async function () {
      const reciente = await crearPedido({
        estado: 'empacado',
        creadoEn: new Date('2026-11-05T15:00:00.000Z'),
      });
      const antiguo = await crearPedido({
        estado: 'empacado',
        creadoEn: new Date('2026-11-04T15:00:00.000Z'),
      });

      const resultado = await tablero();

      expect(numeros(resultado.disponibles, [reciente.numero, antiguo.numero])).toEqual([
        antiguo.numero,
        reciente.numero,
      ]);
    });
  });

  describe('exclusión de pedidos no elegibles', function () {
    it.each(['pendiente', 'facturado', 'entregado', 'cancelado'] as const)(
      'un pedido %s no aparece, con o sin distribuidor',
      async function (estado) {
        const sinDistribuidor = await crearPedido({ estado });
        const conDistribuidor = await crearPedido({ estado, distribuidorId: idDistribuidor });
        const propios = [sinDistribuidor.numero, conDistribuidor.numero];

        const resultado = await tablero();

        expect(numeros(resultado.disponibles, propios)).toEqual([]);
        expect(numeros(resultado.asignadas, propios)).toEqual([]);
      },
    );

    it('un pedido en reparto sin distribuidor no aparece como disponible', async function () {
      const enReparto = await crearPedido({ estado: 'en_reparto' });

      const resultado = await tablero();

      expect(numeros(resultado.disponibles, [enReparto.numero])).toEqual([]);
      expect(numeros(resultado.asignadas, [enReparto.numero])).toEqual([]);
    });
  });

  describe('datos devueltos', function () {
    it('incluye número, estado, fecha, cliente con contacto, indicaciones y líneas', async function () {
      const pedido = await crearPedido({ estado: 'empacado', nota: 'Llamar antes de llegar' });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const simple = await prisma.variante.findUniqueOrThrow({
        where: { id: varianteSimple },
        include: { producto: true },
      });
      const azul = await prisma.variante.findUniqueOrThrow({
        where: { id: varianteAzul },
        include: { producto: true },
      });

      const resultado = await tablero();

      expect(
        resultado.disponibles.find(function (actual) {
          return actual.numero === pedido.numero;
        }),
      ).toEqual({
        numero: pedido.numero,
        estado: 'empacado',
        fecha: pedido.creadoEn.toISOString(),
        fechaEntrega: null,
        cliente: {
          id: idCliente,
          nombre: cliente.nombre,
          telefono: cliente.telefono,
          direccion: cliente.direccion,
        },
        nota: 'Llamar antes de llegar',
        lineas: [
          {
            varianteId: varianteSimple,
            codigo: 'P-001',
            nombre: simple.producto.nombre,
            variante: null,
            codigoVariante: null,
            cantidad: 2,
          },
          {
            varianteId: varianteAzul,
            codigo: 'P-007',
            nombre: azul.producto.nombre,
            variante: 'Azul',
            codigoVariante: azul.codigo,
            cantidad: 1,
          },
        ],
      });
    });

    it('excluye precios, costos y totales', async function () {
      await crearPedido({ estado: 'empacado' });
      await crearPedido({ estado: 'en_reparto', distribuidorId: idDistribuidor });

      const respuesta = await consultar().expect(200);

      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(buscarClaves(respuesta.body, /precio|total|subtotal|credito|saldo/i)).toEqual([]);
      expect(respuesta.text).not.toContain(PRECIO);
      expect(respuesta.text).not.toContain(COSTO);
      const { disponibles, asignadas } = respuesta.body as TableroEntregas;
      expect(Object.keys(respuesta.body as object).sort()).toEqual(['asignadas', 'disponibles']);
      for (const pedido of [...disponibles, ...asignadas]) {
        expect(Object.keys(pedido).sort()).toEqual([
          'cliente',
          'estado',
          'fecha',
          'fechaEntrega',
          'lineas',
          'nota',
          'numero',
        ]);
        expect(Object.keys(pedido.cliente).sort()).toEqual([
          'direccion',
          'id',
          'nombre',
          'telefono',
        ]);
      }
    });

    it('no cambia estados ni asignaciones', async function () {
      const libre = await crearPedido({ estado: 'empacado' });
      const asignado = await crearPedido({ estado: 'en_reparto', distribuidorId: idDistribuidor });
      const antes = await prisma.pedido.findMany({
        where: { id: { in: [libre.id, asignado.id] } },
        orderBy: { id: 'asc' },
      });

      await tablero();

      expect(
        await prisma.pedido.findMany({
          where: { id: { in: [libre.id, asignado.id] } },
          orderBy: { id: 'asc' },
        }),
      ).toEqual(antes);
    });
  });

  describe('aceptar', function () {
    const MENSAJE_TOMADO = 'Otro repartidor ya tomó este pedido';
    const MENSAJE_NO_ACEPTABLE = 'Solo se pueden aceptar pedidos empacados';

    function aceptar(numero: number | string, token = tokenDistribuidor) {
      return request(app.getHttpServer())
        .post(`${RUTA}/${numero}/aceptar`)
        .set('Authorization', `Bearer ${token}`);
    }

    function leer(id: number) {
      return prisma.pedido.findUniqueOrThrow({ where: { id } });
    }

    function mensaje(respuesta: request.Response) {
      return (respuesta.body as { message: string | string[] }).message;
    }

    it('asigna al repartidor un pedido empacado libre sin cambiar su estado', async function () {
      const pedido = await crearPedido({ estado: 'empacado', nota: 'Portería azul' });

      const respuesta = await aceptar(pedido.numero).expect(200);

      expect(respuesta.body).toMatchObject({
        numero: pedido.numero,
        estado: 'empacado',
        nota: 'Portería azul',
        cliente: { id: idCliente },
      });
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(await leer(pedido.id)).toMatchObject({
        estado: 'empacado',
        distribuidorId: idDistribuidor,
      });
      const resultado = await tablero();
      expect(numeros(resultado.asignadas, [pedido.numero])).toEqual([pedido.numero]);
      expect(numeros(resultado.disponibles, [pedido.numero])).toEqual([]);
    });

    it.each(['empacado', 'en_reparto'] as const)(
      'el reintento del mismo repartidor con el pedido %s responde 200 sin cambios',
      async function (estado) {
        const pedido = await crearPedido({ estado, distribuidorId: idDistribuidor });
        const antes = await leer(pedido.id);

        const respuesta = await aceptar(pedido.numero).expect(200);

        expect(respuesta.body).toMatchObject({ numero: pedido.numero, estado });
        expect(await leer(pedido.id)).toEqual(antes);
      },
    );

    it('aceptar dos veces seguidas deja la misma asignación', async function () {
      const pedido = await crearPedido({ estado: 'empacado' });

      const primera = await aceptar(pedido.numero).expect(200);
      const despues = await leer(pedido.id);
      const segunda = await aceptar(pedido.numero).expect(200);

      expect(segunda.body).toEqual(primera.body);
      expect(await leer(pedido.id)).toEqual(despues);
    });

    it('si otro repartidor ya lo tomó responde 409 sin cambios', async function () {
      const otro = await crearUsuarioPrueba('020', 'distribuidor');
      const pedido = await crearPedido({ estado: 'empacado', distribuidorId: otro.id });
      const antes = await leer(pedido.id);

      const respuesta = await aceptar(pedido.numero).expect(409);

      expect(mensaje(respuesta)).toBe(MENSAJE_TOMADO);
      expect(await leer(pedido.id)).toEqual(antes);
    });

    it.each(['pendiente', 'facturado', 'en_reparto', 'entregado', 'cancelado'] as const)(
      'un pedido %s sin repartidor responde 409 sin cambios',
      async function (estado) {
        const pedido = await crearPedido({ estado });
        const antes = await leer(pedido.id);

        const respuesta = await aceptar(pedido.numero).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_ACEPTABLE);
        expect(await leer(pedido.id)).toEqual(antes);
      },
    );

    it('un pedido propio ya entregado responde 409 por estado, no por otro repartidor', async function () {
      const pedido = await crearPedido({ estado: 'entregado', distribuidorId: idDistribuidor });

      const respuesta = await aceptar(pedido.numero).expect(409);

      expect(mensaje(respuesta)).toBe(MENSAJE_NO_ACEPTABLE);
    });

    it.each([99999999, 2147483648])(
      'el pedido inexistente %s responde 404',
      async function (numero) {
        const respuesta = await aceptar(numero).expect(404);

        expect(mensaje(respuesta)).toBe('El pedido no existe');
      },
    );

    it.each(['abc', '1.5', '2e3'])('el número %s responde 400', async function (numero) {
      await aceptar(numero).expect(400);
    });

    describe('permisos', function () {
      it.each([
        [
          'dueño',
          function () {
            return tokenDueno;
          },
        ],
        [
          'encargada',
          function () {
            return tokenEncargada;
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
      ])('el %s sin entregas.gestionar recibe 403 sin asignar', async function (_rol, token) {
        const pedido = await crearPedido({ estado: 'empacado' });

        const respuesta = await aceptar(pedido.numero, token()).expect(403);

        expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
        expect((await leer(pedido.id)).distribuidorId).toBeNull();
      });

      it('sin sesión responde 401 sin asignar', async function () {
        const pedido = await crearPedido({ estado: 'empacado' });

        await request(app.getHttpServer()).post(`${RUTA}/${pedido.numero}/aceptar`).expect(401);
        expect((await leer(pedido.id)).distribuidorId).toBeNull();
      });

      it('con el permiso concedido asigna al usuario que acepta', async function () {
        const encargada = await crearUsuarioPrueba('021', 'encargada');
        await ajustarPermiso(encargada.id, 'entregas.gestionar', 'concedido');
        const pedido = await crearPedido({ estado: 'empacado' });

        await aceptar(pedido.numero, encargada.token).expect(200);

        expect((await leer(pedido.id)).distribuidorId).toBe(encargada.id);
      });
    });

    describe('concurrencia', function () {
      it('dos repartidores aceptando a la vez: uno lo obtiene y el otro recibe 409', async function () {
        const otro = await crearUsuarioPrueba('022', 'distribuidor');
        const pedido = await crearPedido({ estado: 'empacado' });

        const [mia, delOtro] = await Promise.all([
          aceptar(pedido.numero, tokenDistribuidor),
          aceptar(pedido.numero, otro.token),
        ]);

        expect([mia.status, delOtro.status].sort()).toEqual([200, 409]);
        const perdedor = mia.status === 409 ? mia : delOtro;
        expect(mensaje(perdedor)).toBe(MENSAJE_TOMADO);
        const final = await leer(pedido.id);
        expect(final.estado).toBe('empacado');
        expect(final.distribuidorId).toBe(mia.status === 200 ? idDistribuidor : otro.id);
      });

      it('varios reintentos simultáneos del mismo repartidor responden 200 y asignan una vez', async function () {
        const pedido = await crearPedido({ estado: 'empacado' });

        const respuestas = await Promise.all(
          Array.from({ length: 5 }, function () {
            return aceptar(pedido.numero);
          }),
        );

        expect(
          respuestas.map(function (respuesta) {
            return respuesta.status;
          }),
        ).toEqual([200, 200, 200, 200, 200]);
        expect(await leer(pedido.id)).toMatchObject({
          estado: 'empacado',
          distribuidorId: idDistribuidor,
        });
      });
    });
  });

  describe('iniciar', function () {
    const MENSAJE_SIN_ACEPTAR = 'Debes aceptar el pedido antes de iniciar el reparto';
    const MENSAJE_OTRO = 'Este pedido está asignado a otro repartidor';
    const MENSAJE_NO_INICIABLE = 'Solo se puede iniciar el reparto de pedidos empacados';

    function iniciar(numero: number | string, token = tokenDistribuidor) {
      return request(app.getHttpServer())
        .post(`${RUTA}/${numero}/iniciar`)
        .set('Authorization', `Bearer ${token}`);
    }

    function leer(id: number) {
      return prisma.pedido.findUniqueOrThrow({ where: { id } });
    }

    function mensaje(respuesta: request.Response) {
      return (respuesta.body as { message: string | string[] }).message;
    }

    it('pasa un pedido propio de empacado a en reparto y lo devuelve en formato de entregas', async function () {
      const pedido = await crearPedido({
        estado: 'empacado',
        distribuidorId: idDistribuidor,
        nota: 'Casa esquinera',
      });

      const respuesta = await iniciar(pedido.numero).expect(200);

      expect(respuesta.body).toMatchObject({
        numero: pedido.numero,
        estado: 'en_reparto',
        nota: 'Casa esquinera',
        cliente: { id: idCliente },
      });
      expect(Object.keys(respuesta.body as object).sort()).toEqual([
        'cliente',
        'estado',
        'fecha',
        'fechaEntrega',
        'lineas',
        'nota',
        'numero',
      ]);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(await leer(pedido.id)).toMatchObject({
        estado: 'en_reparto',
        distribuidorId: idDistribuidor,
      });
      const resultado = await tablero();
      expect(
        resultado.asignadas.find(function (actual) {
          return actual.numero === pedido.numero;
        })?.estado,
      ).toBe('en_reparto');
    });

    it('aceptar y luego iniciar completa el flujo del repartidor', async function () {
      const pedido = await crearPedido({ estado: 'empacado' });

      await request(app.getHttpServer())
        .post(`${RUTA}/${pedido.numero}/aceptar`)
        .set('Authorization', `Bearer ${tokenDistribuidor}`)
        .expect(200);
      await iniciar(pedido.numero).expect(200);

      expect(await leer(pedido.id)).toMatchObject({
        estado: 'en_reparto',
        distribuidorId: idDistribuidor,
      });
    });

    it('el reintento propio con el pedido ya en reparto responde 200 sin cambios', async function () {
      const pedido = await crearPedido({ estado: 'en_reparto', distribuidorId: idDistribuidor });
      const antes = await leer(pedido.id);

      const respuesta = await iniciar(pedido.numero).expect(200);

      expect(respuesta.body).toMatchObject({ numero: pedido.numero, estado: 'en_reparto' });
      expect(await leer(pedido.id)).toEqual(antes);
    });

    it('un pedido sin repartidor responde 409 y pide aceptarlo primero', async function () {
      const pedido = await crearPedido({ estado: 'empacado' });
      const antes = await leer(pedido.id);

      const respuesta = await iniciar(pedido.numero).expect(409);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_ACEPTAR);
      expect(await leer(pedido.id)).toEqual(antes);
    });

    it.each(['empacado', 'en_reparto'] as const)(
      'un pedido %s de otro repartidor responde 409 sin cambios',
      async function (estado) {
        const otro = await crearUsuarioPrueba('030', 'distribuidor');
        const pedido = await crearPedido({ estado, distribuidorId: otro.id });
        const antes = await leer(pedido.id);

        const respuesta = await iniciar(pedido.numero).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_OTRO);
        expect(await leer(pedido.id)).toEqual(antes);
      },
    );

    it.each(['pendiente', 'facturado', 'entregado', 'cancelado'] as const)(
      'un pedido propio %s responde 409 sin cambios',
      async function (estado) {
        const pedido = await crearPedido({ estado, distribuidorId: idDistribuidor });
        const antes = await leer(pedido.id);

        const respuesta = await iniciar(pedido.numero).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_INICIABLE);
        expect(await leer(pedido.id)).toEqual(antes);
      },
    );

    it.each([99999999, 2147483648])(
      'el pedido inexistente %s responde 404',
      async function (numero) {
        const respuesta = await iniciar(numero).expect(404);

        expect(mensaje(respuesta)).toBe('El pedido no existe');
      },
    );

    it.each(['abc', '1.5', '2e3'])('el número %s responde 400', async function (numero) {
      await iniciar(numero).expect(400);
    });

    describe('permisos', function () {
      it.each([
        [
          'dueño',
          function () {
            return tokenDueno;
          },
        ],
        [
          'encargada',
          function () {
            return tokenEncargada;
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
      ])('el %s sin entregas.gestionar recibe 403 sin cambios', async function (_rol, token) {
        const pedido = await crearPedido({ estado: 'empacado', distribuidorId: idDistribuidor });

        const respuesta = await iniciar(pedido.numero, token()).expect(403);

        expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
        expect((await leer(pedido.id)).estado).toBe('empacado');
      });

      it('sin sesión responde 401 sin cambios', async function () {
        const pedido = await crearPedido({ estado: 'empacado', distribuidorId: idDistribuidor });

        await request(app.getHttpServer()).post(`${RUTA}/${pedido.numero}/iniciar`).expect(401);
        expect((await leer(pedido.id)).estado).toBe('empacado');
      });

      it('al quitar entregas.gestionar el repartidor asignado ya no puede iniciar', async function () {
        const repartidor = await crearUsuarioPrueba('031', 'distribuidor');
        const pedido = await crearPedido({ estado: 'empacado', distribuidorId: repartidor.id });

        await ajustarPermiso(repartidor.id, 'entregas.gestionar', 'quitado');

        await iniciar(pedido.numero, repartidor.token).expect(403);
        expect((await leer(pedido.id)).estado).toBe('empacado');
      });
    });

    describe('concurrencia', function () {
      it('varios inicios simultáneos del mismo repartidor responden 200 y dejan el pedido en reparto', async function () {
        const pedido = await crearPedido({ estado: 'empacado', distribuidorId: idDistribuidor });

        const respuestas = await Promise.all(
          Array.from({ length: 5 }, function () {
            return iniciar(pedido.numero);
          }),
        );

        expect(
          respuestas.map(function (respuesta) {
            return respuesta.status;
          }),
        ).toEqual([200, 200, 200, 200, 200]);
        expect(await leer(pedido.id)).toMatchObject({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });
      });

      it('si otro repartidor intenta aceptar mientras el asignado inicia, la asignación no cambia', async function () {
        const otro = await crearUsuarioPrueba('032', 'distribuidor');
        const pedido = await crearPedido({ estado: 'empacado', distribuidorId: idDistribuidor });

        const [inicio, aceptacion, inicioAjeno] = await Promise.all([
          iniciar(pedido.numero),
          request(app.getHttpServer())
            .post(`${RUTA}/${pedido.numero}/aceptar`)
            .set('Authorization', `Bearer ${otro.token}`),
          iniciar(pedido.numero, otro.token),
        ]);

        expect(inicio.status).toBe(200);
        expect(aceptacion.status).toBe(409);
        expect(inicioAjeno.status).toBe(409);
        expect(mensaje(inicioAjeno)).toBe(MENSAJE_OTRO);
        expect(await leer(pedido.id)).toMatchObject({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });
      });
    });
  });

  describe('entregar', function () {
    const MENSAJE_SIN_REPARTIDOR =
      'Este pedido no tiene repartidor; debe aceptarse e iniciar el reparto antes de entregarlo';
    const MENSAJE_OTRO = 'Este pedido está asignado a otro repartidor';
    const MENSAJE_NO_ENTREGABLE = 'Solo se pueden entregar pedidos en reparto';

    const STOCK = 40;
    const PROMEDIO_SIMPLE = '5000';
    const PROMEDIO_AZUL = '14500';
    let respaldo: {
      id: number;
      stockActual: number;
      stockReservado: number;
      costoPromedio: Prisma.Decimal;
      activo: boolean;
    }[] = [];

    function variantes() {
      return prisma.variante.findMany({
        where: { id: { in: [varianteSimple, varianteAzul] } },
        orderBy: { id: 'asc' },
        select: { id: true, stockActual: true, stockReservado: true, costoPromedio: true },
      });
    }

    async function crearReservado(datos: DatosPedido) {
      const pedido = await crearPedido(datos);
      await prisma.variante.update({
        where: { id: varianteSimple },
        data: { stockReservado: { increment: 2 } },
      });
      await prisma.variante.update({
        where: { id: varianteAzul },
        data: { stockReservado: { increment: 1 } },
      });
      return pedido;
    }

    function movimientosDe(pedidoId: number) {
      return prisma.movimientoInventario.findMany({ where: { pedidoId }, orderBy: { id: 'asc' } });
    }

    beforeAll(async function () {
      respaldo = await prisma.variante.findMany({
        where: { id: { in: [varianteSimple, varianteAzul] } },
        select: {
          id: true,
          stockActual: true,
          stockReservado: true,
          costoPromedio: true,
          activo: true,
        },
      });
    });

    beforeEach(async function () {
      await prisma.variante.update({
        where: { id: varianteSimple },
        data: { stockActual: STOCK, stockReservado: 0, costoPromedio: PROMEDIO_SIMPLE },
      });
      await prisma.variante.update({
        where: { id: varianteAzul },
        data: { stockActual: STOCK, stockReservado: 0, costoPromedio: PROMEDIO_AZUL },
      });
    });

    afterEach(async function () {
      jest.restoreAllMocks();
      await prisma.movimientoInventario.deleteMany({ where: { pedidoId: { in: [...pedidos] } } });
    });

    afterAll(async function () {
      for (const variante of respaldo) {
        await prisma.variante.update({
          where: { id: variante.id },
          data: {
            stockActual: variante.stockActual,
            stockReservado: variante.stockReservado,
            costoPromedio: variante.costoPromedio,
            activo: variante.activo,
          },
        });
      }
    });

    function entregar(numero: number | string, token = tokenDistribuidor) {
      return request(app.getHttpServer())
        .post(`${RUTA}/${numero}/entregar`)
        .set('Authorization', `Bearer ${token}`);
    }

    function leer(id: number) {
      return prisma.pedido.findUniqueOrThrow({ where: { id } });
    }

    function mensaje(respuesta: request.Response) {
      return (respuesta.body as { message: string | string[] }).message;
    }

    it('pasa un pedido propio en reparto a entregado, guarda la fecha y la devuelve', async function () {
      const pedido = await crearReservado({ estado: 'en_reparto', distribuidorId: idDistribuidor });
      const antes = Date.now();

      const respuesta = await entregar(pedido.numero).expect(200);

      const fila = await leer(pedido.id);
      expect(fila).toMatchObject({ estado: 'entregado', distribuidorId: idDistribuidor });
      expect(fila.fechaEntrega).not.toBeNull();
      expect(fila.fechaEntrega!.getTime()).toBeGreaterThanOrEqual(antes - 1000);
      expect(fila.fechaEntrega!.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
      expect(respuesta.body).toMatchObject({
        numero: pedido.numero,
        estado: 'entregado',
        fechaEntrega: fila.fechaEntrega!.toISOString(),
      });
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      const resultado = await tablero();
      expect(numeros(resultado.asignadas, [pedido.numero])).toEqual([]);
      expect(numeros(resultado.disponibles, [pedido.numero])).toEqual([]);
    });

    describe('inventario', function () {
      it('libera la reserva y descuenta el stock de cada línea exactamente una vez', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });
        expect(
          (await variantes()).map(function (v) {
            return [v.id, v.stockActual, v.stockReservado];
          }),
        ).toEqual(
          [
            [varianteSimple, STOCK, 2],
            [varianteAzul, STOCK, 1],
          ].sort(function (a, b) {
            return a[0] - b[0];
          }),
        );

        await entregar(pedido.numero).expect(200);

        expect(
          (await variantes()).map(function (v) {
            return [v.id, v.stockActual, v.stockReservado, v.costoPromedio.toString()];
          }),
        ).toEqual(
          [
            [varianteSimple, STOCK - 2, 0, PROMEDIO_SIMPLE],
            [varianteAzul, STOCK - 1, 0, PROMEDIO_AZUL],
          ].sort(function (a, b) {
            return (a[0] as number) - (b[0] as number);
          }),
        );
      });

      it('registra una salida por línea con el costo copiado en la línea, el pedido y el repartidor', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });

        await entregar(pedido.numero).expect(200);

        const movimientos = await movimientosDe(pedido.id);
        expect(
          movimientos
            .map(function (m) {
              return {
                varianteId: m.varianteId,
                tipo: m.tipo,
                cantidad: m.cantidad,
                costoUnitario: m.costoUnitario?.toString(),
                stockResultante: m.stockResultante,
                usuarioId: m.usuarioId,
                origen: m.origen,
                motivo: m.motivo,
              };
            })
            .sort(function (a, b) {
              return a.varianteId - b.varianteId;
            }),
        ).toEqual(
          [
            {
              varianteId: varianteSimple,
              tipo: 'salida',
              cantidad: -2,
              costoUnitario: new Prisma.Decimal(COSTO).toString(),
              stockResultante: STOCK - 2,
              usuarioId: idDistribuidor,
              origen: 'persona',
              motivo: `Entrega del pedido #${pedido.numero}`,
            },
            {
              varianteId: varianteAzul,
              tipo: 'salida',
              cantidad: -1,
              costoUnitario: '14000',
              stockResultante: STOCK - 1,
              usuarioId: idDistribuidor,
              origen: 'persona',
              motivo: `Entrega del pedido #${pedido.numero}`,
            },
          ].sort(function (a, b) {
            return a.varianteId - b.varianteId;
          }),
        );
      });

      it('el reintento no crea movimientos ni cambia stock, reserva o fecha', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });
        await entregar(pedido.numero).expect(200);
        const despues = {
          pedido: await leer(pedido.id),
          variantes: await variantes(),
          movimientos: await movimientosDe(pedido.id),
        };

        await entregar(pedido.numero).expect(200);
        await entregar(pedido.numero).expect(200);

        expect(await leer(pedido.id)).toEqual(despues.pedido);
        expect(await variantes()).toEqual(despues.variantes);
        expect(await movimientosDe(pedido.id)).toEqual(despues.movimientos);
        expect(despues.movimientos).toHaveLength(2);
      });

      it('entrega aunque el producto se haya desactivado después de la venta', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });
        await prisma.variante.update({ where: { id: varianteAzul }, data: { activo: false } });
        try {
          await entregar(pedido.numero).expect(200);

          expect(await movimientosDe(pedido.id)).toHaveLength(2);
          expect((await leer(pedido.id)).estado).toBe('entregado');
        } finally {
          await prisma.variante.update({ where: { id: varianteAzul }, data: { activo: true } });
        }
      });

      it.each([
        ['falla al marcar entregado', 'marcarEntregado'],
        ['falla al leer las líneas', 'buscarLineasEntrega'],
      ] as const)(
        'si %s, revierte reserva, stock, movimientos, estado y fecha',
        async function (_caso, metodo) {
          const pedido = await crearReservado({
            estado: 'en_reparto',
            distribuidorId: idDistribuidor,
          });
          const antes = { pedido: await leer(pedido.id), variantes: await variantes() };
          jest
            .spyOn(app.get(EntregasRepository, { strict: false }), metodo)
            .mockRejectedValueOnce(new Error('fallo forzado por la prueba'));

          await entregar(pedido.numero).expect(500);

          expect(await leer(pedido.id)).toEqual(antes.pedido);
          expect(await variantes()).toEqual(antes.variantes);
          expect(await movimientosDe(pedido.id)).toEqual([]);
        },
      );

      it('si la reserva no alcanza para liberar, no descuenta nada', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });
        await prisma.variante.update({ where: { id: varianteAzul }, data: { stockReservado: 0 } });
        const antes = { pedido: await leer(pedido.id), variantes: await variantes() };

        await entregar(pedido.numero).expect(500);

        expect(await leer(pedido.id)).toEqual(antes.pedido);
        expect(await variantes()).toEqual(antes.variantes);
        expect(await movimientosDe(pedido.id)).toEqual([]);
      });
    });

    it('aceptar, iniciar y entregar completan el flujo', async function () {
      const pedido = await crearReservado({ estado: 'empacado' });
      for (const accion of ['aceptar', 'iniciar']) {
        await request(app.getHttpServer())
          .post(`${RUTA}/${pedido.numero}/${accion}`)
          .set('Authorization', `Bearer ${tokenDistribuidor}`)
          .expect(200);
      }

      await entregar(pedido.numero).expect(200);

      expect((await leer(pedido.id)).estado).toBe('entregado');
    });

    it('el reintento del mismo repartidor responde 200 sin cambiar la fecha', async function () {
      const pedido = await crearReservado({ estado: 'en_reparto', distribuidorId: idDistribuidor });
      const primera = await entregar(pedido.numero).expect(200);
      const despues = await leer(pedido.id);
      await new Promise(function (resolver) {
        setTimeout(resolver, 20);
      });

      const segunda = await entregar(pedido.numero).expect(200);

      expect(segunda.body).toEqual(primera.body);
      expect(await leer(pedido.id)).toEqual(despues);
    });

    it('un pedido sin repartidor responde 409 sin cambios', async function () {
      const pedido = await crearReservado({ estado: 'en_reparto' });
      const antes = await leer(pedido.id);

      const respuesta = await entregar(pedido.numero).expect(409);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_REPARTIDOR);
      expect(await leer(pedido.id)).toEqual(antes);
    });

    it.each(['en_reparto', 'entregado'] as const)(
      'un pedido %s de otro repartidor responde 409 sin cambios',
      async function (estado) {
        const otro = await crearUsuarioPrueba('040', 'distribuidor');
        const pedido = await crearReservado({ estado, distribuidorId: otro.id });
        const antes = await leer(pedido.id);

        const respuesta = await entregar(pedido.numero).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_OTRO);
        expect(await leer(pedido.id)).toEqual(antes);
      },
    );

    it.each(['pendiente', 'facturado', 'empacado', 'cancelado'] as const)(
      'un pedido propio %s responde 409 sin cambios',
      async function (estado) {
        const pedido = await crearReservado({ estado, distribuidorId: idDistribuidor });
        const antes = await leer(pedido.id);

        const respuesta = await entregar(pedido.numero).expect(409);

        expect(mensaje(respuesta)).toBe(MENSAJE_NO_ENTREGABLE);
        expect(await leer(pedido.id)).toEqual(antes);
      },
    );

    it.each([99999999, 2147483648])(
      'el pedido inexistente %s responde 404',
      async function (numero) {
        const respuesta = await entregar(numero).expect(404);

        expect(mensaje(respuesta)).toBe('El pedido no existe');
      },
    );

    it.each(['abc', '1.5', '2e3'])('el número %s responde 400', async function (numero) {
      await entregar(numero).expect(400);
    });

    describe('permisos', function () {
      it.each([
        [
          'dueño',
          function () {
            return tokenDueno;
          },
        ],
        [
          'encargada',
          function () {
            return tokenEncargada;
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
      ])('el %s sin entregas.gestionar recibe 403 sin cambios', async function (_rol, token) {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });

        const respuesta = await entregar(pedido.numero, token()).expect(403);

        expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
        expect(await leer(pedido.id)).toMatchObject({ estado: 'en_reparto', fechaEntrega: null });
      });

      it('sin sesión responde 401 sin cambios', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });

        await request(app.getHttpServer()).post(`${RUTA}/${pedido.numero}/entregar`).expect(401);
        expect((await leer(pedido.id)).estado).toBe('en_reparto');
      });

      it('al quitar entregas.gestionar el repartidor asignado ya no puede entregar', async function () {
        const repartidor = await crearUsuarioPrueba('041', 'distribuidor');
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: repartidor.id,
        });

        await ajustarPermiso(repartidor.id, 'entregas.gestionar', 'quitado');

        await entregar(pedido.numero, repartidor.token).expect(403);
        expect((await leer(pedido.id)).estado).toBe('en_reparto');
      });
    });

    describe('concurrencia', function () {
      it('entregas simultáneas del mismo repartidor fijan una sola fecha y todas la devuelven', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });

        const respuestas = await Promise.all(
          Array.from({ length: 8 }, function () {
            return entregar(pedido.numero);
          }),
        );

        expect(
          respuestas.map(function (respuesta) {
            return respuesta.status;
          }),
        ).toEqual([200, 200, 200, 200, 200, 200, 200, 200]);
        const fila = await leer(pedido.id);
        const fechas = new Set(
          respuestas.map(function (respuesta) {
            return (respuesta.body as PedidoEntrega).fechaEntrega;
          }),
        );
        expect([...fechas]).toEqual([fila.fechaEntrega!.toISOString()]);
        expect(await movimientosDe(pedido.id)).toHaveLength(2);
      });

      it('con la lectura del pedido demorada dentro de la transacción, el bloqueo mantiene una sola fecha', async function () {
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });
        const repositorio = app.get(EntregasRepository, { strict: false });
        const original = repositorio.buscarAsignacion.bind(repositorio);
        const espia = jest
          .spyOn(repositorio, 'buscarAsignacion')
          .mockImplementation(async function (tx, id) {
            const resultado = await original(tx, id);
            await new Promise(function (resolver) {
              setTimeout(resolver, 150);
            });
            return resultado;
          });
        try {
          const respuestas = await Promise.all(
            Array.from({ length: 4 }, function () {
              return entregar(pedido.numero);
            }),
          );

          expect(
            respuestas.map(function (respuesta) {
              return respuesta.status;
            }),
          ).toEqual([200, 200, 200, 200]);
          const fila = await leer(pedido.id);
          expect(
            new Set(
              respuestas.map(function (respuesta) {
                return (respuesta.body as PedidoEntrega).fechaEntrega;
              }),
            ),
          ).toEqual(new Set([fila.fechaEntrega!.toISOString()]));
          expect(espia).toHaveBeenCalledTimes(4);
          expect(await movimientosDe(pedido.id)).toHaveLength(2);
          const porId = new Map(
            (await variantes()).map(function (variante) {
              return [variante.id, [variante.stockActual, variante.stockReservado]] as const;
            }),
          );
          expect(porId.get(varianteSimple)).toEqual([STOCK - 2, 0]);
          expect(porId.get(varianteAzul)).toEqual([STOCK - 1, 0]);
        } finally {
          espia.mockRestore();
        }
      });

      it('si otro repartidor intenta entregar a la vez, solo cuenta la entrega del asignado', async function () {
        const otro = await crearUsuarioPrueba('042', 'distribuidor');
        const pedido = await crearReservado({
          estado: 'en_reparto',
          distribuidorId: idDistribuidor,
        });

        const [propia, ajena] = await Promise.all([
          entregar(pedido.numero),
          entregar(pedido.numero, otro.token),
        ]);

        expect(propia.status).toBe(200);
        expect(ajena.status).toBe(409);
        expect(await leer(pedido.id)).toMatchObject({
          estado: 'entregado',
          distribuidorId: idDistribuidor,
        });
      });
    });
  });
});
