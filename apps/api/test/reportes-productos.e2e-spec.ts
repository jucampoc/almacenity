import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoFactura,
  EstadoPedido,
  Permiso,
  ReporteProductos,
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
const CONTRASENA_PRUEBA = 'clave-productos-1';
const PREFIJO_TELEFONO = '3990031';
const PREFIJO_CODIGO = 'E2E-RPT-';
const RUTA = '/api/reportes/productos';
const RANGO = '?desde=2043-03-01&hasta=2043-03-31';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_RANGO_INVERTIDO = 'La fecha desde no puede ser posterior a la fecha hasta';

interface Linea {
  varianteId: number;
  cantidad: number;
  precio?: string | number;
}

interface DatosEntrega {
  fechaEntrega: string;
  lineas: Linea[];
  estadoPedido?: EstadoPedido;
  estadoFactura?: EstadoFactura | null;
}

describe('Reporte de productos más entregados (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let idCategoria: number;
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(token: string, consulta = RANGO) {
    return request(app.getHttpServer())
      .get(`${RUTA}${consulta}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function reporte(desde = '2043-03-01', hasta = '2043-03-31', token = tokenDueno) {
    return (await consultar(token, `?desde=${desde}&hasta=${hasta}`).expect(200))
      .body as ReporteProductos;
  }

  function identidades(resultado: ReporteProductos) {
    return resultado.productos.map(function (fila) {
      return fila.variante
        ? `${fila.producto.codigo}/${fila.variante.nombre}`
        : fila.producto.codigo;
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Productos e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, telefono, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function reingresar(usuario: { telefono: string }) {
    return entrar(usuario.telefono, CONTRASENA_PRUEBA);
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearProducto(sufijo: string, nombre: string, variantes: string[] | null) {
    const producto = await prisma.producto.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        codigo: `${PREFIJO_CODIGO}${sufijo}`,
        nombre,
        categoriaId: idCategoria,
        manejaVariantes: variantes !== null,
        variantes: {
          create: (variantes ?? ['Única']).map(function (variante, indice) {
            return {
              nombre: variante,
              codigo: variantes ? `${PREFIJO_CODIGO}${sufijo}-${indice + 1}` : null,
              costoPromedio: 999,
            };
          }),
        },
      },
      include: { variantes: { orderBy: { id: 'asc' } } },
    });
    return producto.variantes.map(function (variante) {
      return variante.id;
    });
  }

  async function crearEntrega(datos: DatosEntrega) {
    const total = datos.lineas.reduce(function (suma, linea) {
      return suma + linea.cantidad * Number(linea.precio ?? 1000);
    }, 0);
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: datos.estadoPedido ?? 'entregado',
        total: total.toFixed(2),
        fechaEntrega: new Date(datos.fechaEntrega),
        detalles: {
          create: datos.lineas.map(function (linea) {
            return {
              varianteId: linea.varianteId,
              cantidad: linea.cantidad,
              precioUnitario: linea.precio ?? 1000,
              costoUnitario: 777,
            };
          }),
        },
      },
    });
    pedidos.add(pedido.id);
    if (datos.estadoFactura !== null) {
      const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
      await prisma.factura.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: (maximo._max.numero ?? 0) + 1,
          pedidoId: pedido.id,
          fecha: new Date('2043-01-15T15:00:00.000Z'),
          formaPago: 'contado',
          total: total.toFixed(2),
          saldo: total.toFixed(2),
          estado: datos.estadoFactura ?? 'pendiente',
        },
      });
    }
  }

  async function limpiar() {
    const ids = [...pedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    const producto = { codigo: { startsWith: PREFIJO_CODIGO } };
    await prisma.variante.deleteMany({ where: { producto } });
    await prisma.producto.deleteMany({ where: producto });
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
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    idCategoria = (await prisma.categoria.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño accede y el desarrollador recibe 403 (D156)', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await consultar(tokenDueno).expect(200);
      await consultar(desarrollador.token).expect(403);
    });

    it('no exige costos.ver', async function () {
      const dueno = await crearUsuarioPrueba('002', 'dueno');
      await ajustarPermiso(dueno.id, 'costos.ver', 'quitado');

      await consultar(await reingresar(dueno)).expect(200);
    });

    it.each([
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
    ])('el %s sin reportes.ver recibe 403', async function (_rol, token) {
      const respuesta = await consultar(token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(`${RUTA}${RANGO}`).expect(401);
    });

    it('quitar reportes.ver retira el acceso y concederlo lo da, con el mismo token si la cuenta no exige MFA', async function () {
      const dueno = await crearUsuarioPrueba('003', 'dueno');
      const encargada = await crearUsuarioPrueba('004', 'encargada');

      await ajustarPermiso(dueno.id, 'reportes.ver', 'quitado');
      await ajustarPermiso(encargada.id, 'reportes.ver', 'concedido');

      await consultar(dueno.token).expect(401);
      await consultar(await reingresar(dueno)).expect(403);
      await consultar(encargada.token).expect(200);
    });
  });

  describe('límites de fecha por entrega en hora de Bogotá', function () {
    it('incluye ambos extremos completos y excluye lo anterior y lo posterior', async function () {
      const [antes] = await crearProducto('A', 'Antes', null);
      const [primero] = await crearProducto('B', 'Primero', null);
      const [ultimo] = await crearProducto('C', 'Último', null);
      const [despues] = await crearProducto('D', 'Después', null);
      await crearEntrega({
        fechaEntrega: '2043-03-10T04:59:59.999Z',
        lineas: [{ varianteId: antes, cantidad: 9 }],
      });
      await crearEntrega({
        fechaEntrega: '2043-03-10T05:00:00.000Z',
        lineas: [{ varianteId: primero, cantidad: 2 }],
      });
      await crearEntrega({
        fechaEntrega: '2043-03-13T04:59:59.999Z',
        lineas: [{ varianteId: ultimo, cantidad: 1 }],
      });
      await crearEntrega({
        fechaEntrega: '2043-03-13T05:00:00.000Z',
        lineas: [{ varianteId: despues, cantidad: 9 }],
      });

      const resultado = await reporte('2043-03-10', '2043-03-12');

      expect(identidades(resultado)).toEqual([`${PREFIJO_CODIGO}B`, `${PREFIJO_CODIGO}C`]);
      expect(resultado.total).toBe(2);
    });
  });

  describe('agrupación', function () {
    it('suma cada variante entre pedidos y separa las variantes del mismo producto', async function () {
      const [roja, azul] = await crearProducto('CAM', 'Camiseta', ['Roja', 'Azul']);
      const [unica] = await crearProducto('ESC', 'Escoba', null);
      await crearEntrega({
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [
          { varianteId: roja, cantidad: 3, precio: 20000 },
          { varianteId: unica, cantidad: 4, precio: 8000 },
        ],
      });
      await crearEntrega({
        fechaEntrega: '2043-03-20T15:00:00.000Z',
        lineas: [
          { varianteId: roja, cantidad: 2, precio: 21000 },
          { varianteId: azul, cantidad: 1, precio: 20000 },
        ],
      });

      const resultado = await reporte();

      expect(resultado.productos).toEqual([
        {
          posicion: 1,
          producto: { codigo: `${PREFIJO_CODIGO}CAM`, nombre: 'Camiseta' },
          variante: { codigo: `${PREFIJO_CODIGO}CAM-1`, nombre: 'Roja' },
          unidadesEntregadas: 5,
          ventasBrutas: 102000,
        },
        {
          posicion: 2,
          producto: { codigo: `${PREFIJO_CODIGO}ESC`, nombre: 'Escoba' },
          variante: null,
          unidadesEntregadas: 4,
          ventasBrutas: 32000,
        },
        {
          posicion: 3,
          producto: { codigo: `${PREFIJO_CODIGO}CAM`, nombre: 'Camiseta' },
          variante: { codigo: `${PREFIJO_CODIGO}CAM-2`, nombre: 'Azul' },
          unidadesEntregadas: 1,
          ventasBrutas: 20000,
        },
      ]);
      expect(resultado).toMatchObject({ total: 3, limite: 20 });
    });

    it('un producto sin variantes aparece una sola vez y sin variante', async function () {
      const [unica] = await crearProducto('SOLO', 'Trapero', null);
      await crearEntrega({
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [{ varianteId: unica, cantidad: 2 }],
      });
      await crearEntrega({
        fechaEntrega: '2043-03-06T15:00:00.000Z',
        lineas: [{ varianteId: unica, cantidad: 3 }],
      });

      const [fila] = (await reporte()).productos;

      expect(fila).toEqual({
        posicion: 1,
        producto: { codigo: `${PREFIJO_CODIGO}SOLO`, nombre: 'Trapero' },
        variante: null,
        unidadesEntregadas: 5,
        ventasBrutas: 5000,
      });
    });
  });

  describe('orden y desempate', function () {
    it('ordena por unidades y desempata por código de producto y nombre de variante', async function () {
      const [zeta] = await crearProducto('Z', 'Zeta', null);
      const [alfa] = await crearProducto('A', 'Alfa', null);
      const [verde, amarilla] = await crearProducto('M', 'Media', ['Verde', 'Amarilla']);
      const [mayor] = await crearProducto('Y', 'Mayor', null);
      await crearEntrega({
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [
          { varianteId: zeta, cantidad: 2, precio: 99999 },
          { varianteId: alfa, cantidad: 2, precio: 1 },
          { varianteId: verde, cantidad: 2 },
          { varianteId: amarilla, cantidad: 2 },
          { varianteId: mayor, cantidad: 7, precio: '0.01' },
        ],
      });

      const primera = await reporte();
      const segunda = await reporte();

      expect(identidades(primera)).toEqual([
        `${PREFIJO_CODIGO}Y`,
        `${PREFIJO_CODIGO}A`,
        `${PREFIJO_CODIGO}M/Amarilla`,
        `${PREFIJO_CODIGO}M/Verde`,
        `${PREFIJO_CODIGO}Z`,
      ]);
      expect(primera).toEqual(segunda);
      expect(
        primera.productos.map(function (fila) {
          return fila.posicion;
        }),
      ).toEqual([1, 2, 3, 4, 5]);
    });
  });

  describe('exclusiones', function () {
    it.each(['facturado', 'empacado', 'en_reparto', 'cancelado'] as const)(
      'excluye un pedido %s aunque tenga fecha de entrega en el período',
      async function (estadoPedido) {
        const [variante] = await crearProducto('X', 'Excluido', null);
        await crearEntrega({
          estadoPedido,
          estadoFactura: estadoPedido === 'cancelado' ? 'anulada' : 'pendiente',
          fechaEntrega: '2043-03-05T15:00:00.000Z',
          lineas: [{ varianteId: variante, cantidad: 5 }],
        });

        expect(await reporte()).toEqual({
          desde: '2043-03-01',
          hasta: '2043-03-31',
          limite: 20,
          total: 0,
          productos: [],
        });
      },
    );

    it('excluye pedidos entregados con factura anulada o sin factura', async function () {
      const [variante] = await crearProducto('X', 'Excluido', null);
      const [incluida] = await crearProducto('I', 'Incluido', null);
      await crearEntrega({
        estadoFactura: 'anulada',
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [{ varianteId: variante, cantidad: 5 }],
      });
      await crearEntrega({
        estadoFactura: null,
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [{ varianteId: variante, cantidad: 5 }],
      });
      await crearEntrega({
        estadoFactura: 'pagada',
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [{ varianteId: incluida, cantidad: 1 }],
      });

      expect(identidades(await reporte())).toEqual([`${PREFIJO_CODIGO}I`]);
    });
  });

  describe('decimales', function () {
    it('calcula las ventas brutas con el precio copiado y decimales exactos', async function () {
      const [variante] = await crearProducto('DEC', 'Decimal', null);
      const [grande] = await crearProducto('BIG', 'Grande', null);
      await crearEntrega({
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [
          { varianteId: variante, cantidad: 1, precio: '0.10' },
          { varianteId: grande, cantidad: 7, precio: '1234567.89' },
        ],
      });
      await crearEntrega({
        fechaEntrega: '2043-03-06T15:00:00.000Z',
        lineas: [{ varianteId: variante, cantidad: 1, precio: '0.20' }],
      });

      const resultado = await reporte();

      expect(
        resultado.productos.map(function (fila) {
          return [fila.producto.codigo, fila.unidadesEntregadas, fila.ventasBrutas];
        }),
      ).toEqual([
        [`${PREFIJO_CODIGO}BIG`, 7, 8641975.23],
        [`${PREFIJO_CODIGO}DEC`, 2, 0.3],
      ]);
    });
  });

  describe('límite de resultados', function () {
    it('devuelve como máximo 20 filas e informa el total de productos y variantes', async function () {
      const nombres = Array.from({ length: 25 }, function (_valor, indice) {
        return `T${String(indice + 1).padStart(2, '0')}`;
      });
      const variantes = await crearProducto('LIM', 'Tallas', nombres);
      await crearEntrega({
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: variantes.map(function (varianteId, indice) {
          return { varianteId, cantidad: indice + 1 };
        }),
      });

      const resultado = await reporte();

      expect(resultado.limite).toBe(20);
      expect(resultado.total).toBe(25);
      expect(resultado.productos).toHaveLength(20);
      expect(resultado.productos[0]).toMatchObject({
        posicion: 1,
        variante: { nombre: 'T25' },
        unidadesEntregadas: 25,
      });
      expect(resultado.productos[19]).toMatchObject({
        posicion: 20,
        variante: { nombre: 'T06' },
        unidadesEntregadas: 6,
      });
    });

    it('sin entregas devuelve una lista vacía', async function () {
      expect(await reporte()).toEqual({
        desde: '2043-03-01',
        hasta: '2043-03-31',
        limite: 20,
        total: 0,
        productos: [],
      });
    });
  });

  describe('respuesta mínima y solo lectura', function () {
    it('no incluye costos, clientes, identificadores internos ni stock', async function () {
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const [variante] = await crearProducto('PRI', 'Privado', ['Única talla', 'Otra']);
      await crearEntrega({
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [{ varianteId: variante, cantidad: 1 }],
      });

      const respuesta = await consultar(tokenDueno).expect(200);
      const cuerpo = respuesta.body as ReporteProductos;

      expect(Object.keys(cuerpo).sort()).toEqual([
        'desde',
        'hasta',
        'limite',
        'productos',
        'total',
      ]);
      expect(Object.keys(cuerpo.productos[0]).sort()).toEqual([
        'posicion',
        'producto',
        'unidadesEntregadas',
        'variante',
        'ventasBrutas',
      ]);
      expect(Object.keys(cuerpo.productos[0].producto).sort()).toEqual(['codigo', 'nombre']);
      expect(Object.keys(cuerpo.productos[0].variante ?? {}).sort()).toEqual(['codigo', 'nombre']);
      expect(respuesta.text).not.toContain(cliente.nombre);
      expect(respuesta.text).not.toContain('777');
      expect(respuesta.text).not.toContain('999');
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(respuesta.body, /id$|cliente|telefono|stock|categoria|ubicacion|pedido/i),
      ).toEqual([]);
    });

    it('consultar no modifica pedidos, facturas ni variantes, y la ruta no admite escritura', async function () {
      const [variante] = await crearProducto('RO', 'Lectura', null);
      await crearEntrega({
        fechaEntrega: '2043-03-05T15:00:00.000Z',
        lineas: [{ varianteId: variante, cantidad: 1 }],
      });
      async function estado() {
        return {
          pedidos: await prisma.pedido.findMany({ orderBy: { id: 'asc' } }),
          facturas: await prisma.factura.findMany({ orderBy: { id: 'asc' } }),
          variantes: await prisma.variante.findMany({ orderBy: { id: 'asc' } }),
        };
      }
      const antes = await estado();

      await reporte();

      expect(await estado()).toEqual(antes);
      for (const metodo of ['post', 'put', 'patch', 'delete'] as const) {
        await request(app.getHttpServer())
          [metodo](`${RUTA}${RANGO}`)
          .set('Authorization', `Bearer ${tokenDueno}`)
          .expect(404);
      }
    });
  });

  describe('validación', function () {
    it.each([
      ['', 'La fecha desde es obligatoria'],
      ['?desde=2043-03-01', 'La fecha hasta es obligatoria'],
      ['?desde=2043-3-1&hasta=2043-03-31', 'La fecha desde debe tener el formato AAAA-MM-DD'],
      ['?desde=2043-03-01&hasta=2043-02-30', 'La fecha hasta no es una fecha válida'],
    ])('rechaza %s con 400', async function (consulta, mensaje) {
      const respuesta = await consultar(tokenDueno, consulta).expect(400);

      expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
    });

    it('rechaza un rango invertido y filtros no soportados con 400', async function () {
      const respuesta = await consultar(tokenDueno, '?desde=2043-03-02&hasta=2043-03-01').expect(
        400,
      );

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_RANGO_INVERTIDO);
      await consultar(tokenDueno, `${RANGO}&limite=100`).expect(400);
    });
  });
});
