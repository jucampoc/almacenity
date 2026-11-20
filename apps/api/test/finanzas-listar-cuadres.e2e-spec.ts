import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  PaginaCuadres,
  Permiso,
  RespuestaInicioSesion,
  ResumenCuadre,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { limpiarExcepciones } from './excepciones-prueba';
import { buscarClaves, clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-cuadres-1';
const PREFIJO_TELEFONO = '3990024';
const RUTA = '/api/finanzas/cuadres';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_PAGINA = 'La página debe ser un número entero mayor o igual a 1';
const MENSAJE_POR_PAGINA = 'El tamaño de página debe ser un número entero entre 1 y 50';

interface DatosCuadre {
  repartidorId: number;
  recibidoPorId?: number;
  fecha?: Date;
  esperado?: string | number;
  entregado?: string | number;
  pagos?: number;
}

describe('Listado de cuadres de efectivo (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let repartidor: { id: number; nombre: string; telefono: string };
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(consulta = '', token = tokenEncargada) {
    return request(app.getHttpServer())
      .get(`${RUTA}${consulta}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function pagina(consulta = '', token = tokenEncargada) {
    return (await consultar(consulta, token).expect(200)).body as PaginaCuadres;
  }

  function ids(cuadres: ResumenCuadre[]) {
    return cuadres.map(function (cuadre) {
      return cuadre.id;
    });
  }

  async function crearUsuario(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cuadres e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, nombre: usuario.nombre, telefono };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function crearCuadre(datos: DatosCuadre) {
    const esperado = datos.esperado ?? 10000;
    const entregado = datos.entregado ?? esperado;
    const cuadre = await prisma.cuadreEfectivo.create({
      data: {
        distribuidorId: datos.repartidorId,
        recibidoPorId: datos.recibidoPorId ?? idEncargada,
        fecha: datos.fecha,
        montoEsperado: esperado,
        montoEntregado: entregado,
        diferencia: Number(entregado) - Number(esperado),
      },
    });
    for (let indice = 0; indice < (datos.pagos ?? 0); indice += 1) {
      const pedido = await prisma.pedido.create({
        data: {
          clienteId: idCliente,
          creadoPorId: idEncargada,
          estado: 'entregado',
          distribuidorId: datos.repartidorId,
          total: 1000,
          fechaEntrega: new Date(),
        },
      });
      pedidos.add(pedido.id);
      const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
      const factura = await prisma.factura.create({
        data: {
          numero: (maximo._max.numero ?? 0) + 1,
          pedidoId: pedido.id,
          formaPago: 'contado',
          total: 1000,
          saldo: 0,
          estado: 'pagada',
        },
      });
      await prisma.pago.create({
        data: {
          facturaId: factura.id,
          monto: 1000,
          medio: 'efectivo',
          recibidoPorId: datos.repartidorId,
          confirmado: true,
          confirmadoPorId: idEncargada,
          cuadreId: cuadre.id,
        },
      });
    }
    return cuadre;
  }

  async function limpiar() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    const idsPedidos = [...pedidos];
    await limpiarExcepciones(prisma);
    await prisma.pago.deleteMany({ where: { factura: { pedidoId: { in: idsPedidos } } } });
    await prisma.cuadreEfectivo.deleteMany({
      where: { OR: [{ distribuidor: usuario }, { recibidoPor: usuario }] },
    });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: idsPedidos } } });
    await prisma.pedido.deleteMany({ where: { id: { in: idsPedidos } } });
    pedidos.clear();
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
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
  });

  beforeEach(async function () {
    repartidor = await crearUsuario('100', 'distribuidor');
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño, la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuario('001', 'desarrollador');
      const token = await entrar(desarrollador.telefono, CONTRASENA_PRUEBA);

      await pagina('', tokenDueno);
      await pagina('', tokenEncargada);
      await pagina('', token);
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
    ])('el %s sin cuadres.registrar recibe 403 sin datos', async function (_rol, token) {
      await crearCuadre({ repartidorId: repartidor.id, esperado: '76543.21' });

      const respuesta = await consultar('', token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('76543');
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('quitar cuadres.registrar retira el acceso y concederlo lo da, con el mismo token', async function () {
      const encargada = await crearUsuario('002', 'encargada');
      const empacador = await crearUsuario('003', 'empacador');
      const tokenNueva = await entrar(encargada.telefono, CONTRASENA_PRUEBA);
      const tokenEmpacadorNuevo = await entrar(empacador.telefono, CONTRASENA_PRUEBA);
      await consultar('', tokenNueva).expect(200);
      await consultar('', tokenEmpacadorNuevo).expect(403);

      await ajustarPermiso(encargada.id, 'cuadres.registrar', 'quitado');
      await ajustarPermiso(empacador.id, 'cuadres.registrar', 'concedido');

      await consultar('', tokenNueva).expect(403);
      await consultar('', tokenEmpacadorNuevo).expect(200);
    });
  });

  describe('contenido y privacidad', function () {
    it('devuelve id, fecha, repartidor, quién recibió, montos exactos, diferencia y cantidad de pagos', async function () {
      const encargada = await prisma.usuario.findUniqueOrThrow({ where: { id: idEncargada } });
      const fecha = new Date('2026-11-15T22:10:00.000Z');
      const cuadre = await crearCuadre({
        repartidorId: repartidor.id,
        fecha,
        esperado: '15000.3',
        entregado: '14999.8',
        pagos: 2,
      });

      const respuesta = await consultar(`?repartidorId=${repartidor.id}`).expect(200);

      expect(respuesta.body).toEqual({
        cuadres: [
          {
            id: cuadre.id,
            fecha: fecha.toISOString(),
            repartidor: { id: repartidor.id, nombre: repartidor.nombre },
            recibidoPor: { id: idEncargada, nombre: encargada.nombre },
            montoEsperado: 15000.3,
            montoEntregado: 14999.8,
            diferencia: -0.5,
            cantidadPagos: 2,
          },
        ],
        total: 1,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 1,
      });
      expect(respuesta.text).not.toContain(repartidor.telefono);
      expect(respuesta.text).not.toContain(encargada.telefono);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          (respuesta.body as PaginaCuadres).cuadres,
          /telefono|direccion|correo|rol|^pagos$|factura|cliente|saldo|origen|clave/i,
        ),
      ).toEqual([]);
    });

    it('un cuadre sin pagos y un sobrante se muestran tal cual', async function () {
      await crearCuadre({ repartidorId: repartidor.id, esperado: 0, entregado: '200.1' });

      const [cuadre] = (await pagina(`?repartidorId=${repartidor.id}`)).cuadres;

      expect(cuadre).toMatchObject({
        montoEsperado: 0,
        montoEntregado: 200.1,
        diferencia: 200.1,
        cantidadPagos: 0,
      });
    });

    it('consultar no modifica cuadres ni pagos', async function () {
      const cuadre = await crearCuadre({ repartidorId: repartidor.id, pagos: 1 });
      function leer() {
        return Promise.all([
          prisma.cuadreEfectivo.findUniqueOrThrow({ where: { id: cuadre.id } }),
          prisma.pago.findMany({ where: { cuadreId: cuadre.id } }),
        ]);
      }
      const antes = await leer();

      await pagina();
      await pagina(`?repartidorId=${repartidor.id}`, tokenDueno);

      expect(await leer()).toEqual(antes);
    });
  });

  describe('filtros', function () {
    it('repartidorId devuelve solo los cuadres de ese repartidor', async function () {
      const otro = await crearUsuario('010', 'distribuidor');
      const propio = await crearCuadre({ repartidorId: repartidor.id });
      const ajeno = await crearCuadre({ repartidorId: otro.id });

      const delPrimero = await pagina(`?repartidorId=${repartidor.id}`);
      const delOtro = await pagina(`?repartidorId=${otro.id}`);
      const todos = await pagina();

      expect(ids(delPrimero.cuadres)).toEqual([propio.id]);
      expect(delPrimero.total).toBe(1);
      expect(ids(delOtro.cuadres)).toEqual([ajeno.id]);
      expect(ids(todos.cuadres)).toEqual(expect.arrayContaining([propio.id, ajeno.id]));
    });

    it('filtra por quien fue el repartidor, no por quien recibió', async function () {
      const encargada = await crearUsuario('011', 'encargada');
      const cuadre = await crearCuadre({
        repartidorId: repartidor.id,
        recibidoPorId: encargada.id,
      });

      expect(ids((await pagina(`?repartidorId=${encargada.id}`)).cuadres)).toEqual([]);
      expect(ids((await pagina(`?repartidorId=${repartidor.id}`)).cuadres)).toEqual([cuadre.id]);
    });

    it('un repartidor sin cuadres devuelve una página vacía', async function () {
      expect(await pagina(`?repartidorId=${repartidor.id}`)).toEqual({
        cuadres: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
      });
    });
  });

  describe('fechas en hora de Bogotá', function () {
    async function crearBordes() {
      return {
        nocheDel9: await crearCuadre({
          repartidorId: repartidor.id,
          fecha: new Date('2026-11-10T04:59:59.999Z'),
        }),
        inicioDel10: await crearCuadre({
          repartidorId: repartidor.id,
          fecha: new Date('2026-11-10T05:00:00.000Z'),
        }),
        finDel10: await crearCuadre({
          repartidorId: repartidor.id,
          fecha: new Date('2026-11-11T04:59:59.999Z'),
        }),
        inicioDel11: await crearCuadre({
          repartidorId: repartidor.id,
          fecha: new Date('2026-11-11T05:00:00.000Z'),
        }),
      };
    }

    it('desde y hasta incluyen días completos de Bogotá', async function () {
      const bordes = await crearBordes();
      const base = `?repartidorId=${repartidor.id}`;

      expect(ids((await pagina(`${base}&desde=2026-11-10&hasta=2026-11-10`)).cuadres)).toEqual([
        bordes.finDel10.id,
        bordes.inicioDel10.id,
      ]);
      expect(ids((await pagina(`${base}&desde=2026-11-10`)).cuadres)).toEqual([
        bordes.inicioDel11.id,
        bordes.finDel10.id,
        bordes.inicioDel10.id,
      ]);
      expect(ids((await pagina(`${base}&hasta=2026-11-09`)).cuadres)).toEqual([
        bordes.nocheDel9.id,
      ]);
      expect(ids((await pagina(`${base}&desde=2026-11-11&hasta=2026-11-11`)).cuadres)).toEqual([
        bordes.inicioDel11.id,
      ]);
    });

    it('combina el rango con el repartidor', async function () {
      const otro = await crearUsuario('020', 'distribuidor');
      const propio = await crearCuadre({
        repartidorId: repartidor.id,
        fecha: new Date('2026-11-10T15:00:00.000Z'),
      });
      await crearCuadre({ repartidorId: otro.id, fecha: new Date('2026-11-10T15:00:00.000Z') });

      expect(
        ids(
          (await pagina(`?repartidorId=${repartidor.id}&desde=2026-11-10&hasta=2026-11-10`))
            .cuadres,
        ),
      ).toEqual([propio.id]);
    });
  });

  describe('validación', function () {
    it.each([
      ['repartidorId=0', 'La persona responsable debe ser un número entero positivo'],
      ['repartidorId=-1', 'La persona responsable debe ser un número entero positivo'],
      ['repartidorId=1.5', 'La persona responsable debe ser un número entero positivo'],
      ['repartidorId=abc', 'La persona responsable debe ser un número entero positivo'],
      ['repartidorId=2147483648', 'La persona responsable debe ser un número entero positivo'],
      ['desde=10-11-2026', 'La fecha desde debe tener el formato AAAA-MM-DD'],
      ['desde=2026-02-30', 'La fecha desde no es una fecha válida'],
      ['hasta=2026/11/10', 'La fecha hasta debe tener el formato AAAA-MM-DD'],
      ['hasta=2026-13-01', 'La fecha hasta no es una fecha válida'],
      ['pagina=0', MENSAJE_PAGINA],
      ['porPagina=51', MENSAJE_POR_PAGINA],
    ])('rechaza %s con 400', async function (consulta, mensaje) {
      const respuesta = await consultar(`?${consulta}`).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
    });

    it('rechaza un rango con desde posterior a hasta', async function () {
      const respuesta = await consultar('?desde=2026-11-11&hasta=2026-11-10').expect(400);

      expect((respuesta.body as { message: string }).message).toBe(
        'La fecha desde no puede ser posterior a la fecha hasta',
      );
    });

    it('rechaza filtros no soportados', async function () {
      await consultar('?estado=abierto').expect(400);
    });
  });

  describe('orden y paginación', function () {
    async function crearVarios() {
      const antiguo = await crearCuadre({
        repartidorId: repartidor.id,
        fecha: new Date('2026-11-10T10:00:00.000Z'),
      });
      const empateA = await crearCuadre({
        repartidorId: repartidor.id,
        fecha: new Date('2026-11-12T10:00:00.000Z'),
      });
      const empateB = await crearCuadre({
        repartidorId: repartidor.id,
        fecha: new Date('2026-11-12T10:00:00.000Z'),
      });
      const reciente = await crearCuadre({
        repartidorId: repartidor.id,
        fecha: new Date('2026-11-14T10:00:00.000Z'),
      });
      const medio = await crearCuadre({
        repartidorId: repartidor.id,
        fecha: new Date('2026-11-11T10:00:00.000Z'),
      });
      return [reciente.id, empateB.id, empateA.id, medio.id, antiguo.id];
    }

    it('ordena del más reciente al más antiguo, con id descendente como desempate', async function () {
      const esperado = await crearVarios();

      const resultado = await pagina(`?repartidorId=${repartidor.id}`);

      expect(ids(resultado.cuadres)).toEqual(esperado);
      expect(resultado).toMatchObject({ total: 5, pagina: 1, porPagina: 20, totalPaginas: 1 });
    });

    it('pagina con pagina y porPagina conservando el orden', async function () {
      const esperado = await crearVarios();
      const base = `?repartidorId=${repartidor.id}&porPagina=2`;

      const primera = await pagina(base);
      const segunda = await pagina(`${base}&pagina=2`);
      const tercera = await pagina(`${base}&pagina=3`);
      const fuera = await pagina(`${base}&pagina=4`);

      expect(ids(primera.cuadres)).toEqual(esperado.slice(0, 2));
      expect(ids(segunda.cuadres)).toEqual(esperado.slice(2, 4));
      expect(ids(tercera.cuadres)).toEqual(esperado.slice(4));
      expect(fuera.cuadres).toEqual([]);
      for (const [resultado, numero] of [
        [primera, 1],
        [segunda, 2],
        [tercera, 3],
        [fuera, 4],
      ] as const) {
        expect(resultado).toMatchObject({
          total: 5,
          pagina: numero,
          porPagina: 2,
          totalPaginas: 3,
        });
      }
    });

    it('acepta porPagina 50', async function () {
      expect((await pagina('?porPagina=50')).porPagina).toBe(50);
    });
  });
});
