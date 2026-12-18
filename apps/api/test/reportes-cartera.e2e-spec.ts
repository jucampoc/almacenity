import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  EstadoFactura,
  Permiso,
  ReporteCartera,
  RespuestaInicioSesion,
  TramoCartera,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  fechaEnZona,
  finDelDia,
  inicioDelDia,
  sumarDias,
} from './../src/comun/fechas/zona-horaria';
import { Prisma } from './../src/generated/prisma/client';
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
const CONTRASENA_PRUEBA = 'clave-cartera-1';
const PREFIJO_TELEFONO = '3990030';
const RUTA = '/api/reportes/cartera';
const TOTAL_FACTURA = '9999999999.99';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const TRAMOS: TramoCartera[] = [
  'sin_vencimiento',
  'por_vencer',
  'vencida_1_30',
  'vencida_31_60',
  'vencida_61_90',
  'vencida_mas_90',
];

interface DatosFactura {
  vencimiento: Date | null;
  saldo: string | number;
  estado?: EstadoFactura;
}

type Delta = Partial<Record<TramoCartera, { cantidad: number; saldo: string }>>;

describe('Reporte de cartera por vencimiento (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(token: string) {
    return request(app.getHttpServer()).get(RUTA).set('Authorization', `Bearer ${token}`);
  }

  async function cartera(token = tokenDueno) {
    return (await consultar(token).expect(200)).body as ReporteCartera;
  }

  function hoy() {
    return fechaEnZona(new Date());
  }

  function venceHaceDias(dias: number) {
    return finDelDia(sumarDias(hoy(), -dias));
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cartera e2e ${sufijo}`,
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

  async function crearFactura(datos: DatosFactura) {
    const estado = datos.estado ?? 'pendiente';
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: estado === 'anulada' ? 'cancelado' : 'entregado',
        total: TOTAL_FACTURA,
      },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    return prisma.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: datos.vencimiento ? 'financiado' : 'contado',
        fechaVencimiento: datos.vencimiento,
        total: TOTAL_FACTURA,
        saldo: datos.saldo,
        estado,
      },
    });
  }

  function esperarDelta(antes: ReporteCartera, despues: ReporteCartera, delta: Delta) {
    expect(
      despues.tramos.map(function (tramo) {
        return tramo.tramo;
      }),
    ).toEqual(TRAMOS);
    let cantidad = 0;
    let saldo = new Prisma.Decimal(0);
    for (const [indice, tramo] of TRAMOS.entries()) {
      const cambio = delta[tramo] ?? { cantidad: 0, saldo: '0' };
      cantidad += cambio.cantidad;
      saldo = saldo.plus(cambio.saldo);
      expect(despues.tramos[indice]).toEqual({
        tramo,
        cantidad: antes.tramos[indice].cantidad + cambio.cantidad,
        saldo: new Prisma.Decimal(antes.tramos[indice].saldo).plus(cambio.saldo).toNumber(),
      });
    }
    expect(despues.cantidad).toBe(antes.cantidad + cantidad);
    expect(despues.saldo).toBe(new Prisma.Decimal(antes.saldo).plus(saldo).toNumber());
  }

  async function limpiar() {
    const ids = [...pedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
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
      await request(app.getHttpServer()).get(RUTA).expect(401);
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

  describe('fecha de corte', function () {
    it('es la fecha actual de Bogotá y siempre devuelve los seis tramos en orden', async function () {
      const resultado = await cartera();

      expect(resultado.fechaCorte).toBe(hoy());
      expect(
        resultado.tramos.map(function (tramo) {
          return tramo.tramo;
        }),
      ).toEqual(TRAMOS);
    });
  });

  describe('límites de vencimiento en hora de Bogotá', function () {
    it('clasifica cada borde de tramo por días vencidos desde la fecha de corte', async function () {
      const antes = await cartera();
      await crearFactura({ vencimiento: venceHaceDias(-10), saldo: 1 });
      await crearFactura({ vencimiento: venceHaceDias(0), saldo: 2 });
      await crearFactura({ vencimiento: venceHaceDias(1), saldo: 4 });
      await crearFactura({ vencimiento: venceHaceDias(30), saldo: 8 });
      await crearFactura({ vencimiento: venceHaceDias(31), saldo: 16 });
      await crearFactura({ vencimiento: venceHaceDias(60), saldo: 32 });
      await crearFactura({ vencimiento: venceHaceDias(61), saldo: 64 });
      await crearFactura({ vencimiento: venceHaceDias(90), saldo: 128 });
      await crearFactura({ vencimiento: venceHaceDias(91), saldo: 256 });
      await crearFactura({ vencimiento: venceHaceDias(400), saldo: 512 });

      esperarDelta(antes, await cartera(), {
        por_vencer: { cantidad: 2, saldo: '3' },
        vencida_1_30: { cantidad: 2, saldo: '12' },
        vencida_31_60: { cantidad: 2, saldo: '48' },
        vencida_61_90: { cantidad: 2, saldo: '192' },
        vencida_mas_90: { cantidad: 2, saldo: '768' },
      });
    });

    it('una factura que vence hoy a cualquier hora sigue por vencer', async function () {
      const antes = await cartera();
      await crearFactura({ vencimiento: inicioDelDia(hoy()), saldo: 1 });
      await crearFactura({ vencimiento: finDelDia(hoy()), saldo: 2 });

      esperarDelta(antes, await cartera(), { por_vencer: { cantidad: 2, saldo: '3' } });
    });

    it('usa el día de vencimiento en Bogotá y no el día UTC', async function () {
      const antes = await cartera();
      const ayer = sumarDias(hoy(), -1);
      const ayerTarde = new Date(inicioDelDia(ayer).getTime() + 22 * 3600 * 1000);
      const hace31Tarde = new Date(
        inicioDelDia(sumarDias(hoy(), -31)).getTime() + 23 * 3600 * 1000,
      );
      expect(ayerTarde.toISOString().slice(0, 10)).toBe(hoy());
      await crearFactura({ vencimiento: ayerTarde, saldo: 5 });
      await crearFactura({ vencimiento: hace31Tarde, saldo: 7 });

      esperarDelta(antes, await cartera(), {
        vencida_1_30: { cantidad: 1, saldo: '5' },
        vencida_31_60: { cantidad: 1, saldo: '7' },
      });
    });
  });

  describe('sin vencimiento', function () {
    it('las facturas sin fecha de vencimiento van en su propio tramo', async function () {
      const antes = await cartera();
      await crearFactura({ vencimiento: null, saldo: '1500.25' });
      await crearFactura({ vencimiento: null, saldo: '0.75' });

      esperarDelta(antes, await cartera(), {
        sin_vencimiento: { cantidad: 2, saldo: '1501' },
      });
    });
  });

  describe('saldo exacto', function () {
    it('suma los saldos con decimales exactos por tramo y en total', async function () {
      const antes = await cartera();
      await crearFactura({ vencimiento: venceHaceDias(5), saldo: '0.10' });
      await crearFactura({ vencimiento: venceHaceDias(6), saldo: '0.20' });
      await crearFactura({ vencimiento: venceHaceDias(100), saldo: '9999999999.99' });
      await crearFactura({ vencimiento: venceHaceDias(120), saldo: '9999999999.99' });
      await crearFactura({ vencimiento: null, saldo: '0.01' });

      esperarDelta(antes, await cartera(), {
        vencida_1_30: { cantidad: 2, saldo: '0.30' },
        vencida_mas_90: { cantidad: 2, saldo: '19999999999.98' },
        sin_vencimiento: { cantidad: 1, saldo: '0.01' },
      });
    });

    it('el total suma tramos distintos sin errores de redondeo', async function () {
      const antes = await cartera();
      await crearFactura({ vencimiento: null, saldo: '0.10' });
      await crearFactura({ vencimiento: venceHaceDias(-1), saldo: '0.20' });

      esperarDelta(antes, await cartera(), {
        sin_vencimiento: { cantidad: 1, saldo: '0.10' },
        por_vencer: { cantidad: 1, saldo: '0.20' },
      });
    });

    it('usa el saldo actual, no el total ni los pagos', async function () {
      const antes = await cartera();
      const factura = await crearFactura({ vencimiento: venceHaceDias(3), saldo: '4321.09' });

      esperarDelta(antes, await cartera(), {
        vencida_1_30: { cantidad: 1, saldo: '4321.09' },
      });
      expect(factura.total.toFixed(2)).toBe(TOTAL_FACTURA);
    });
  });

  describe('exclusiones', function () {
    it('excluye las facturas anuladas y las de saldo cero', async function () {
      const antes = await cartera();
      await crearFactura({ vencimiento: venceHaceDias(10), saldo: 700, estado: 'anulada' });
      await crearFactura({ vencimiento: null, saldo: 700, estado: 'anulada' });
      await crearFactura({ vencimiento: venceHaceDias(10), saldo: 0, estado: 'pagada' });
      await crearFactura({ vencimiento: null, saldo: 0 });
      await crearFactura({ vencimiento: venceHaceDias(10), saldo: '0.01' });

      esperarDelta(antes, await cartera(), {
        vencida_1_30: { cantidad: 1, saldo: '0.01' },
      });
    });
  });

  describe('privacidad y solo lectura', function () {
    it('devuelve solo fecha de corte, totales y tramos, sin clientes, costos ni identificadores', async function () {
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idCliente } });
      await crearFactura({ vencimiento: venceHaceDias(10), saldo: 1000 });

      const respuesta = await consultar(tokenDueno).expect(200);
      const cuerpo = respuesta.body as ReporteCartera;

      expect(Object.keys(cuerpo).sort()).toEqual(['cantidad', 'fechaCorte', 'saldo', 'tramos']);
      for (const tramo of cuerpo.tramos) {
        expect(Object.keys(tramo).sort()).toEqual(['cantidad', 'saldo', 'tramo']);
      }
      expect(respuesta.text).not.toContain(cliente.nombre);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(respuesta.body, /cliente|telefono|direccion|nombre|id$|numero|pedido/i),
      ).toEqual([]);
    });

    it('consultar no modifica facturas', async function () {
      await crearFactura({ vencimiento: venceHaceDias(10), saldo: 1000 });
      const antes = await prisma.factura.findMany({ orderBy: { id: 'asc' } });

      await cartera();

      expect(await prisma.factura.findMany({ orderBy: { id: 'asc' } })).toEqual(antes);
    });
  });
});
