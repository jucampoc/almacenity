import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { fechaEnZona } from './../src/comun/fechas/zona-horaria';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-reportes.e2e-spec.ts';
const TELEFONO_DUENO_A = process.env.SEMILLA_DUENO_TELEFONO as string;
const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const TABLAS = [
  'clientes',
  'productos',
  'variantes',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'pagos',
  'devoluciones',
];
const MARCAS_B = ['aislamiento B', 'AISB-'];
const NUMERO_B = 920001;
const PRECIO_B = '777777';
const UNIDADES_B = 50;

describe('Aislamiento de los reportes agregados entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let token: string;
  let rutas: Record<string, string>;
  const lineaBase: Record<string, unknown> = {};

  async function huella(empresaId: number): Promise<Record<string, string>> {
    const resultado: Record<string, string> = {};
    for (const tabla of TABLAS) {
      const [fila] = await prisma.$queryRawUnsafe<{ huella: string }[]>(
        `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t WHERE t."empresa_id" = $1`,
        empresaId,
      );
      resultado[tabla] = fila.huella;
    }
    return resultado;
  }

  async function consultar(ruta: string): Promise<unknown> {
    const respuesta = await request(app.getHttpServer())
      .get(rutas[ruta])
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token))
      .expect(200);
    return respuesta.body;
  }

  async function agregarDatosIdentificablesDeB(): Promise<void> {
    const ahora = new Date();
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: semilla.empresaId,
        numero: NUMERO_B,
        clienteId: semilla.clienteId,
        creadoPorId: semilla.usuarios.encargada.id,
        distribuidorId: semilla.usuarios.distribuidor.id,
        estado: 'entregado',
        total: '38888850',
        fechaEntrega: ahora,
        detalles: {
          create: {
            varianteId: semilla.varianteId,
            cantidad: UNIDADES_B,
            precioUnitario: PRECIO_B,
            costoUnitario: '1',
          },
        },
      },
      include: { detalles: true },
    });
    await prisma.factura.create({
      data: {
        empresaId: semilla.empresaId,
        numero: NUMERO_B,
        pedidoId: pedido.id,
        fecha: ahora,
        formaPago: 'financiado',
        fechaVencimiento: new Date(ahora.getTime() - 40 * 86400000),
        total: '38888850',
        saldo: '38888850',
      },
    });
    await prisma.devolucion.create({
      data: {
        empresaId: semilla.empresaId,
        pedidoDetalleId: pedido.detalles[0].id,
        cantidad: 1,
        motivo: 'Crédito identificable de B',
        estado: 'aprobada',
        montoCredito: PRECIO_B,
        resueltoPorId: semilla.usuarios.encargada.id,
        fechaResolucion: ahora,
      },
    });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    semilla = await sembrarEmpresaB(prisma);
    const hoy = fechaEnZona(new Date());
    const rango = `desde=${hoy}&hasta=${hoy}`;
    rutas = {
      'GET /api/reportes/ventas': `/api/reportes/ventas?${rango}`,
      'GET /api/reportes/utilidad': `/api/reportes/utilidad?${rango}`,
      'GET /api/reportes/productos': `/api/reportes/productos?${rango}`,
      'GET /api/reportes/cartera': '/api/reportes/cartera',
    };
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono: TELEFONO_DUENO_A, contrasena: CONTRASENA_A })
      .expect(200);
    token = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
    for (const ruta of Object.keys(rutas)) {
      lineaBase[ruta] = await consultar(ruta);
    }
    await agregarDatosIdentificablesDeB();
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('cubre exactamente las rutas que el inventario de rutas asigna a este archivo', function () {
    const asignadas = Object.entries(INVENTARIO_RUTAS)
      .filter(function ([, estado]) {
        return 'caso' in estado && estado.caso === ARCHIVO_CASOS;
      })
      .map(function ([ruta]) {
        return ruta;
      })
      .sort();

    expect(Object.keys(rutas).sort()).toEqual(asignadas);
  });

  it('B tiene en el mismo rango ventas, entregas, créditos y cartera identificables', async function () {
    const [fila] = await prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS "n" FROM "pedido_detalles"
       WHERE "empresa_id" = $1 AND "precio_unitario" = $2::numeric`,
      semilla.empresaId,
      PRECIO_B,
    );
    expect(fila.n).toBe(1);
  });

  it.each([
    'GET /api/reportes/ventas',
    'GET /api/reportes/utilidad',
    'GET /api/reportes/productos',
    'GET /api/reportes/cartera',
  ])(
    '%s con credenciales de A no incluye ventas, clientes, productos, pagos ni agregados de B',
    async function (ruta) {
      const antesA = await huella(EMPRESA_INICIAL_ID);
      const antesB = await huella(semilla.empresaId);

      const cuerpo = await consultar(ruta);

      expect(cuerpo).toEqual(lineaBase[ruta]);
      const texto = JSON.stringify(cuerpo);
      for (const marca of [...MARCAS_B, '777777', '38888850']) {
        expect(texto).not.toContain(marca);
      }
      expect(await huella(EMPRESA_INICIAL_ID)).toEqual(antesA);
      expect(await huella(semilla.empresaId)).toEqual(antesB);
    },
  );
});
