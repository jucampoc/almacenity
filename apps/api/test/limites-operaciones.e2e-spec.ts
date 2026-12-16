import 'dotenv/config';
import { Logger, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { ConfigService } from '@nestjs/config';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { CLAVE_LIMITE_OPERACION } from './../src/comun/decoradores/limite-operacion.decorator';
import { CLAVE_PERMISO_PLATAFORMA } from './../src/comun/decoradores/plataforma.decorator';
import { CLAVE_PUBLICO } from './../src/comun/decoradores/publico.decorator';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import { ALMACEN_LIMITES_PLATAFORMA } from './../src/plataforma/limites/almacen-limites';
import { AlmacenLimitesPostgresql } from './../src/plataforma/limites/almacen-limites-postgresql';
import { claveDeOperacion } from './../src/seguridad/limites-operaciones/reglas-limites-operaciones';
import { hashDeClave } from './../src/plataforma/limites/almacen-limites-postgresql';
import { peticionCentral } from './cuentas-e2e';
import { poolPropietario } from './propietario';

const UMBRAL = 5;
const VARIABLES = {
  CONFIAR_PROXY: '1',
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  LIMITE_OPERACION_RESTABLECIMIENTO_POR_MINUTO: String(UMBRAL),
  LIMITE_OPERACION_ACTIVACION_POR_MINUTO: String(UMBRAL),
};
const SIN_LIMITE_POR_OPERACION = [
  'POST catalogo/compra/resultado',
  'POST catalogo/compra/traspasos',
  'POST seguridad/registro-cliente/condiciones',
  'POST ventas/compra/traspasos/consumir',
  'POST ventas/compra/variantes',
];

describe('Límite compartido por operación sensible (D210, e2e)', function () {
  const anteriores: Record<string, string | undefined> = {};
  const abiertas = new Set<NestExpressApplication>();

  async function crearInstancia(almacen?: AlmacenLimitesPostgresql) {
    const constructor = Test.createTestingModule({ imports: [AppModule, DiscoveryModule] });
    if (almacen) {
      constructor.overrideProvider(ALMACEN_LIMITES_PLATAFORMA).useValue(almacen);
    }
    const app = (await constructor.compile()).createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    abiertas.add(app);
    return app;
  }

  async function cerrar(app: NestExpressApplication): Promise<void> {
    abiertas.delete(app);
    await app.close();
  }

  async function pedir(app: NestExpressApplication, ip: string, ruta = 'restablecimiento') {
    return peticionCentral(app, 'post', `/api/seguridad/${ruta}`)
      .set('X-Forwarded-For', ip)
      .send({});
  }

  function bloqueadas(respuestas: request.Response[]): number {
    return respuestas.filter(function (respuesta) {
      return respuesta.status === 429;
    }).length;
  }

  beforeAll(function () {
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
  });

  afterEach(async function () {
    for (const app of [...abiertas]) {
      await cerrar(app);
    }
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterAll(function () {
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
  });

  it('dos instancias con solicitudes simultáneas dejan pasar exactamente el umbral, y un reinicio no lo olvida', async function () {
    const primera = await crearInstancia();
    const segunda = await crearInstancia();
    const ip = '203.0.113.40';
    const respuestas = await Promise.all(
      Array.from({ length: 24 }, function (_vacio, indice) {
        return pedir(indice % 2 === 0 ? primera : segunda, ip);
      }),
    );
    expect(bloqueadas(respuestas)).toBe(24 - UMBRAL);
    const rechazada = respuestas.find(function (respuesta) {
      return respuesta.status === 429;
    }) as request.Response;
    expect(Number(rechazada.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(rechazada.headers['retry-after'])).toBeLessThanOrEqual(60);

    await cerrar(primera);
    await cerrar(segunda);
    const reiniciada = await crearInstancia();
    expect((await pedir(reiniciada, ip)).status).toBe(429);
    expect((await pedir(reiniciada, ip, 'restablecimiento/completar')).status).toBe(429);
    expect((await pedir(reiniciada, '203.0.113.41')).status).toBe(400);
    expect((await pedir(reiniciada, ip, 'activacion')).status).toBe(400);

    const { rows } = await poolPropietario().query<{ clave_hash: string; fallos: number }>(
      'SELECT clave_hash, fallos FROM limites_plataforma WHERE clave_hash = $1',
      [hashDeClave(claveDeOperacion('restablecimiento', ip))],
    );
    expect(rows).toMatchObject([{ fallos: 26 }]);
    await poolPropietario().query(
      `UPDATE limites_plataforma SET inicio = now() - interval '2 minutes',
         ultimo = now() - interval '1 minute', vence_en = now() - interval '1 second'`,
    );
    expect((await pedir(reiniciada, ip)).status).toBe(400);
  }, 60_000);

  it('sin el almacén las operaciones limitadas responden 503 con una alerta sin la IP; el resto sigue', async function () {
    const caida = new ConexionPlataformaService({
      get: function () {
        return 'postgresql://nadie:clave-ficticia@127.0.0.1:1/almacenity_e2e';
      },
    } as unknown as ConfigService);
    const app = await crearInstancia(new AlmacenLimitesPostgresql(caida));
    const lineas: string[] = [];
    const alerta = jest.spyOn(Logger.prototype, 'error').mockImplementation(function (linea) {
      lineas.push(String(linea));
    });
    try {
      for (let vez = 0; vez < 3; vez += 1) {
        const respuesta = await pedir(app, '203.0.113.42');
        expect(respuesta.status).toBe(503);
        expect(respuesta.headers).not.toHaveProperty('retry-after');
      }
      await request(app.getHttpServer()).get('/api/salud').expect(200);
    } finally {
      alerta.mockRestore();
      await caida.onModuleDestroy();
    }
    expect(lineas).toHaveLength(1);
    expect(JSON.parse(lineas[0])).toEqual({
      alerta: 'limitador_no_disponible',
      operacion: 'restablecimiento',
      omitidasAntes: 0,
      fecha: expect.any(String) as string,
    });

    const recuperada = await crearInstancia();
    expect((await pedir(recuperada, '203.0.113.42')).status).toBe(400);
  }, 60_000);

  it('toda escritura pública y toda acción con permiso de soporte declara su operación', async function () {
    const app = await crearInstancia();
    const escaner = app.get(MetadataScanner);
    const sinMarca: string[] = [];
    for (const envoltorio of app.get(DiscoveryService).getControllers()) {
      const clase = envoltorio.metatype as (new (...args: unknown[]) => unknown) | null;
      if (!clase) {
        continue;
      }
      const prototipo = clase.prototype as Record<string, object>;
      for (const nombre of escaner.getAllMethodNames(prototipo)) {
        const manejador = prototipo[nombre];
        const metodo = Reflect.getMetadata(METHOD_METADATA, manejador) as RequestMethod | undefined;
        if (metodo === undefined || metodo === RequestMethod.GET) {
          continue;
        }
        const leer = function (clave: string): unknown {
          return (
            (Reflect.getMetadata(clave, manejador) as unknown) ??
            (Reflect.getMetadata(clave, clase) as unknown)
          );
        };
        const permiso = (leer(CLAVE_PERMISO_PLATAFORMA) as string | undefined) ?? '';
        const exigible =
          leer(CLAVE_PUBLICO) === true ||
          /^plataforma\.(reclamos|avisos_vinculo|cola_correo)\./.test(permiso);
        if (exigible && !leer(CLAVE_LIMITE_OPERACION)) {
          const base = Reflect.getMetadata(PATH_METADATA, clase) as string;
          const ruta = Reflect.getMetadata(PATH_METADATA, manejador) as string;
          sinMarca.push(`${RequestMethod[metodo]} ${[base, ruta].join('/').replace(/\/+$/, '')}`);
        }
      }
    }
    expect(sinMarca.sort()).toEqual(SIN_LIMITE_POR_OPERACION);
  }, 30_000);
});
