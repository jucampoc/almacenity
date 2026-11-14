import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoDevolucion,
  PaginaDevoluciones,
  Permiso,
  RespuestaInicioSesion,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-devoluciones-1';
const PREFIJO_TELEFONO = '3990010';
const RUTA = '/api/ventas/devoluciones';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const COSTO_SIMPLE = '7777.77';
const COSTO_VARIANTE = '8888.88';

interface DatosDevolucion {
  detalle?: 'simple' | 'variante';
  estado?: EstadoDevolucion;
  creadoEn?: Date;
  cantidad?: number;
  motivo?: string;
  montoCredito?: number;
  fotos?: number;
}

describe('Consulta de devoluciones (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let numeroPedido: number;
  let idPedido: number;
  let detalleSimple: number;
  let detalleVariante: number;
  let varianteSimple: number;
  let varianteAzul: number;

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, ruta: string) {
    return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
  }

  async function consultar(consulta = '', token = tokenEncargada) {
    const respuesta = await como(token, `${RUTA}${consulta}`).expect(200);
    return respuesta.body as PaginaDevoluciones;
  }

  async function ids(consulta = '') {
    const separador = consulta ? `${consulta}&` : '?';
    const { devoluciones } = await consultar(`${separador}porPagina=50`);
    return devoluciones.map(function (devolucion) {
      return devolucion.id;
    });
  }

  async function crearDevolucion(datos: DatosDevolucion = {}) {
    const estado = datos.estado ?? 'pendiente';
    const resuelta = estado !== 'pendiente';
    const devolucion = await prisma.devolucion.create({
      data: {
        pedidoDetalleId: datos.detalle === 'variante' ? detalleVariante : detalleSimple,
        cantidad: datos.cantidad ?? 1,
        motivo: datos.motivo ?? 'Llegó con la tapa rota',
        estado,
        montoCredito: datos.montoCredito ?? 0,
        resueltoPorId: resuelta ? idEncargada : null,
        fechaResolucion: resuelta ? new Date('2026-10-20T15:00:00.000Z') : null,
        creadoEn: datos.creadoEn,
      },
    });
    for (let indice = 0; indice < (datos.fotos ?? 0); indice++) {
      await prisma.devolucionFoto.create({
        data: { devolucionId: devolucion.id, url: `/api/archivos/devoluciones/${indice}.webp` },
      });
    }
    return devolucion.id;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Devoluciones e2e ${sufijo}`,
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

  async function limpiarDevoluciones() {
    const devolucion = { pedidoDetalle: { pedidoId: idPedido } };
    await prisma.devolucionFoto.deleteMany({ where: { devolucion } });
    await prisma.devolucion.deleteMany({ where: devolucion });
  }

  async function limpiarUsuarios() {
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
    await limpiarUsuarios();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } }))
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
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        total: 53800,
        detalles: {
          create: [
            {
              varianteId: varianteSimple,
              cantidad: 2,
              precioUnitario: 9900,
              costoUnitario: COSTO_SIMPLE,
            },
            {
              varianteId: varianteAzul,
              cantidad: 3,
              precioUnitario: 22000,
              costoUnitario: COSTO_VARIANTE,
            },
          ],
        },
      },
    });
    idPedido = pedido.id;
    numeroPedido = pedido.numero;
    detalleSimple = (
      await prisma.pedidoDetalle.findFirstOrThrow({
        where: { pedidoId: idPedido, varianteId: varianteSimple },
      })
    ).id;
    detalleVariante = (
      await prisma.pedidoDetalle.findFirstOrThrow({
        where: { pedidoId: idPedido, varianteId: varianteAzul },
      })
    ).id;
  });

  afterEach(async function () {
    await limpiarDevoluciones();
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await limpiarDevoluciones();
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: idPedido } });
    await prisma.pedido.delete({ where: { id: idPedido } });
    await app.close();
  });

  describe('autorización', function () {
    it('la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await consultar('', tokenEncargada);
      await consultar('', desarrollador.token);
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
      await crearDevolucion();

      const respuesta = await como(token(), RUTA).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('Llegó con la tapa rota');
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('conceder el permiso da acceso y quitarlo lo retira con el mismo token', async function () {
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await como(empacador.token, RUTA).expect(403);
      await como(encargada.token, RUTA).expect(200);

      await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

      await como(empacador.token, RUTA).expect(200);
      await como(encargada.token, RUTA).expect(403);
    });
  });

  describe('contenido', function () {
    it('identifica la devolución con su pedido, cliente, producto y variante', async function () {
      const id = await crearDevolucion({
        detalle: 'variante',
        cantidad: 2,
        motivo: 'Manchada de fábrica',
        fotos: 2,
      });

      const { devoluciones } = await consultar();

      const fila = await prisma.devolucion.findUniqueOrThrow({ where: { id } });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      const variante = await prisma.variante.findUniqueOrThrow({ where: { id: varianteAzul } });
      expect(
        devoluciones.find(function (devolucion) {
          return devolucion.id === id;
        }),
      ).toEqual({
        id,
        fecha: fila.creadoEn.toISOString(),
        estado: 'pendiente',
        cantidad: 2,
        motivo: 'Manchada de fábrica',
        montoCredito: 0,
        fotos: 2,
        pedido: { numero: numeroPedido, estado: 'entregado' },
        cliente: { id: idCliente, nombre: cliente.nombre },
        linea: {
          varianteId: varianteAzul,
          codigo: 'P-007',
          nombre: 'Toalla de baño',
          variante: 'Azul',
          codigoVariante: variante.codigo,
          cantidadPedida: 3,
          precioUnitario: 22000,
        },
        resolucion: null,
      });
    });

    it('en un producto sin variantes no muestra la variante única', async function () {
      const id = await crearDevolucion({ detalle: 'simple' });

      const { devoluciones } = await consultar();

      const devolucion = devoluciones.find(function (actual) {
        return actual.id === id;
      });
      expect(devolucion?.linea).toMatchObject({
        varianteId: varianteSimple,
        codigo: 'P-001',
        variante: null,
        codigoVariante: null,
        cantidadPedida: 2,
        precioUnitario: 9900,
      });
    });

    it('una devolución resuelta incluye quién la resolvió, cuándo y el crédito', async function () {
      const id = await crearDevolucion({ estado: 'aprobada', montoCredito: 9900.5 });

      const { devoluciones } = await consultar();

      const encargada = await prisma.usuario.findUniqueOrThrow({ where: { id: idEncargada } });
      expect(
        devoluciones.find(function (devolucion) {
          return devolucion.id === id;
        }),
      ).toMatchObject({
        estado: 'aprobada',
        montoCredito: 9900.5,
        resolucion: {
          fecha: '2026-10-20T15:00:00.000Z',
          usuario: { id: idEncargada, nombre: encargada.nombre },
        },
      });
    });

    it('no expone costos, datos de contacto, URLs de fotos ni campos internos', async function () {
      await crearDevolucion({ detalle: 'simple', fotos: 1 });
      await crearDevolucion({ detalle: 'variante', estado: 'rechazada' });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });

      const respuesta = await como(tokenEncargada, `${RUTA}?porPagina=50`).expect(200);
      const { devoluciones } = respuesta.body as PaginaDevoluciones;

      expect(devoluciones.length).toBeGreaterThanOrEqual(2);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          devoluciones,
          /telefono|direccion|url|origen|pedidoDetalleId|resueltoPorId|creadoPor|clienteId|rol|correo/i,
        ),
      ).toEqual([]);
      expect(respuesta.text).not.toContain(COSTO_SIMPLE);
      expect(respuesta.text).not.toContain(COSTO_VARIANTE);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      expect(respuesta.text).not.toContain('/api/archivos/devoluciones');
      for (const devolucion of devoluciones) {
        expect(Object.keys(devolucion).sort()).toEqual([
          'cantidad',
          'cliente',
          'estado',
          'fecha',
          'fotos',
          'id',
          'linea',
          'montoCredito',
          'motivo',
          'pedido',
          'resolucion',
        ]);
        expect(Object.keys(devolucion.cliente).sort()).toEqual(['id', 'nombre']);
        expect(Object.keys(devolucion.pedido).sort()).toEqual(['estado', 'numero']);
      }
    });

    it('consultar no modifica las devoluciones', async function () {
      const id = await crearDevolucion();
      const antes = await prisma.devolucion.findUniqueOrThrow({ where: { id } });

      await consultar();

      await expect(prisma.devolucion.findUniqueOrThrow({ where: { id } })).resolves.toEqual(antes);
    });
  });

  describe('filtros', function () {
    it('sin estado incluye pendientes, aprobadas y rechazadas', async function () {
      const pendiente = await crearDevolucion();
      const aprobada = await crearDevolucion({ estado: 'aprobada' });
      const rechazada = await crearDevolucion({ estado: 'rechazada' });

      await expect(ids()).resolves.toEqual(
        expect.arrayContaining([pendiente, aprobada, rechazada]),
      );
    });

    it.each(['pendiente', 'aprobada', 'rechazada'] as const)(
      'filtra por estado %s',
      async function (estado) {
        const creadas = {
          pendiente: await crearDevolucion(),
          aprobada: await crearDevolucion({ estado: 'aprobada' }),
          rechazada: await crearDevolucion({ estado: 'rechazada' }),
        };

        const pagina = await consultar(`?estado=${estado}&porPagina=50`);

        expect(
          pagina.devoluciones.map(function (devolucion) {
            return devolucion.id;
          }),
        ).toContain(creadas[estado]);
        for (const devolucion of pagina.devoluciones) {
          expect(devolucion.estado).toBe(estado);
        }
        expect(pagina.total).toBe(await prisma.devolucion.count({ where: { estado } }));
      },
    );

    it('un estado sin devoluciones devuelve una página vacía', async function () {
      await crearDevolucion();

      await expect(consultar('?estado=rechazada')).resolves.toEqual({
        devoluciones: [],
        total: await prisma.devolucion.count({ where: { estado: 'rechazada' } }),
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
      });
    });

    it.each([
      '?estado=abierta',
      '?estado=PENDIENTE',
      '?estado=',
      '?estado=pendiente&estado=aprobada',
    ])('rechaza %s con 400', async function (consulta) {
      await como(tokenEncargada, `${RUTA}${consulta}`).expect(400);
    });
  });

  describe('paginación', function () {
    it('por defecto usa la página 1 y 20 por página', async function () {
      await expect(consultar()).resolves.toMatchObject({ pagina: 1, porPagina: 20 });
    });

    it('acepta hasta 50 por página', async function () {
      await expect(consultar('?porPagina=50')).resolves.toMatchObject({ porPagina: 50 });
    });

    it('recorre de la más reciente a la más antigua sin repetir ni saltar, combinando el estado', async function () {
      const creadas: number[] = [];
      for (let dia = 1; dia <= 4; dia++) {
        creadas.push(
          await crearDevolucion({
            estado: 'rechazada',
            creadoEn: new Date(`2001-02-0${dia}T15:00:00.000Z`),
          }),
        );
      }
      const empate = await crearDevolucion({
        estado: 'rechazada',
        creadoEn: new Date('2001-02-04T15:00:00.000Z'),
      });
      await crearDevolucion({
        estado: 'pendiente',
        creadoEn: new Date('2001-02-03T15:00:00.000Z'),
      });
      const total = await prisma.devolucion.count({ where: { estado: 'rechazada' } });
      const totalPaginas = Math.ceil(total / 2);

      const lista: number[] = [];
      for (let numero = 1; numero <= totalPaginas; numero++) {
        const pagina = await consultar(`?estado=rechazada&pagina=${numero}&porPagina=2`);
        expect(pagina).toMatchObject({ total, pagina: numero, porPagina: 2, totalPaginas });
        lista.push(
          ...pagina.devoluciones.map(function (devolucion) {
            return devolucion.id;
          }),
        );
      }

      expect(lista).toHaveLength(total);
      expect(new Set(lista).size).toBe(total);
      expect(lista.slice(-5)).toEqual([empate, ...creadas.reverse()]);
    });

    it('una página después de la última viene vacía con el total real', async function () {
      await crearDevolucion();

      const pagina = await consultar('?pagina=9999&porPagina=50');

      expect(pagina.devoluciones).toEqual([]);
      expect(pagina.total).toBeGreaterThan(0);
      expect(pagina.pagina).toBe(9999);
    });

    it.each(['?porPagina=51', '?porPagina=0', '?porPagina=abc', '?pagina=0', '?pagina=1.5'])(
      'rechaza %s con 400',
      async function (consulta) {
        await como(tokenEncargada, `${RUTA}${consulta}`).expect(400);
      },
    );
  });
});
