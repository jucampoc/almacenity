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
import { PrismaService } from './../src/prisma/prisma.service';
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
});
