import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { Logger, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { ConfigService } from '@nestjs/config';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  CLAVE_IDENTIFICADOR_LIMITE,
  CLAVE_LIMITE_OPERACION,
} from './../src/comun/decoradores/limite-operacion.decorator';
import { CLAVE_PERMISO_PLATAFORMA } from './../src/comun/decoradores/plataforma.decorator';
import { CLAVE_PUBLICO } from './../src/comun/decoradores/publico.decorator';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import { ALMACEN_LIMITES_PLATAFORMA } from './../src/plataforma/limites/almacen-limites';
import { AlmacenLimitesPostgresql } from './../src/plataforma/limites/almacen-limites-postgresql';
import { claveDeOperacion } from './../src/seguridad/limites-operaciones/reglas-limites-operaciones';
import { hashDeClave } from './../src/plataforma/limites/almacen-limites-postgresql';
import { huellaDeClave } from './../src/plataforma/limites/huella-claves';
import { ConexionLimitesService } from './../src/plataforma/conexion/conexion-limites.service';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { hostDeEmpresa } from './dominio-e2e';
import { peticionCentral } from './cuentas-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const UMBRAL = 5;
const VARIABLES = {
  CONFIAR_PROXY: '1',
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  LIMITE_OPERACION_RESTABLECIMIENTO_POR_MINUTO: String(UMBRAL),
  LIMITE_OPERACION_ACTIVACION_POR_MINUTO: String(UMBRAL),
};
const SOLO_POR_IP = [
  'plataforma/verificacion-correo',
  'seguridad/activacion',
  'seguridad/activacion/consultar',
  'seguridad/correo-acceso/confirmar',
  'seguridad/mfa/ingreso/passkeys/opciones',
  'seguridad/mfa/ingreso/passkeys/opciones-registro',
  'seguridad/mfa/ingreso/passkeys/registro',
  'seguridad/mfa/ingreso/passkeys/verificar',
  'seguridad/mfa/ingreso/recuperacion',
  'seguridad/mfa/ingreso/totp',
  'seguridad/mfa/ingreso/totp/confirmar',
  'seguridad/mfa/ingreso/totp/verificar',
  'seguridad/restablecimiento/completar',
];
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

  async function cuentaFicticia() {
    const prisma = clientePropietario();
    const existente = 'limites.existente@ejemplo.test';
    const { codigoEmpresa } = await prisma.empresa.findUniqueOrThrow({ where: { id: 1 } });
    if (!(await prisma.usuario.findFirst({ where: { correo: existente } }))) {
      const { id } = await prisma.usuario.create({
        data: {
          nombre: 'Cuenta ficticia de límites',
          correo: existente,
          contrasenaHash: 'sin-uso',
          ...(await asignacionDeRol('encargada')),
        },
      });
      await prisma.usuario.update({ where: { id }, data: { correoVerificadoEn: new Date() } });
    }
    return { codigoEmpresa: codigoEmpresa as string, existente };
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
      await app.get(TareasCuentasService).esperar();
      await cerrar(app);
    }
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterAll(async function () {
    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE enlaces_cuenta DISABLE TRIGGER USER;
        DELETE FROM enlaces_cuenta WHERE usuario_id IN
          (SELECT id FROM usuarios WHERE correo = 'limites.existente@ejemplo.test');
        ALTER TABLE enlaces_cuenta ENABLE TRIGGER USER;
        DELETE FROM usuarios WHERE correo = 'limites.existente@ejemplo.test';
      END $$`);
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
      get: function (variable: string) {
        return variable === 'DATABASE_URL_PLATAFORMA'
          ? 'postgresql://nadie:clave-ficticia@127.0.0.1:1/almacenity_e2e'
          : undefined;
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
    const sinIdentificador: string[] = [];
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
        const base = Reflect.getMetadata(PATH_METADATA, clase) as string;
        const ruta = Reflect.getMetadata(PATH_METADATA, manejador) as string;
        if (leer(CLAVE_LIMITE_OPERACION) && !leer(CLAVE_IDENTIFICADOR_LIMITE)) {
          sinIdentificador.push([base, ruta].join('/').replace(/\/+$/, ''));
        }
        if (exigible && !leer(CLAVE_LIMITE_OPERACION)) {
          sinMarca.push(`${RequestMethod[metodo]} ${[base, ruta].join('/').replace(/\/+$/, '')}`);
        }
      }
    }
    expect(sinMarca.sort()).toEqual(SIN_LIMITE_POR_OPERACION);
    expect(sinIdentificador.sort()).toEqual(SOLO_POR_IP);
  }, 30_000);

  describe('dimensión por identificador, proxies y límite general (D215 a D217)', function () {
    const CLAVE = randomBytes(32);

    async function conVariables<T>(valores: Record<string, string>, operacion: () => Promise<T>) {
      const previas = Object.fromEntries(
        Object.keys(valores).map(function (variable) {
          return [variable, process.env[variable]];
        }),
      );
      Object.assign(process.env, valores);
      try {
        return await operacion();
      } finally {
        for (const [variable, valor] of Object.entries(previas)) {
          if (valor === undefined) {
            delete process.env[variable];
          } else {
            process.env[variable] = valor;
          }
        }
      }
    }

    function estados(respuestas: request.Response[]): number[] {
      return respuestas.map(function (respuesta) {
        return respuesta.status;
      });
    }

    it('en el mismo Wi-Fi una cuenta no gasta el límite de otra, cambiar de IP no lo evita y no se sabe cuál existe', async function () {
      const { codigoEmpresa, existente } = await cuentaFicticia();
      await conVariables(
        {
          LIMITE_OPERACION_RESTABLECIMIENTO_POR_MINUTO: '8',
          LIMITE_OPERACION_RESTABLECIMIENTO_POR_IDENTIFICADOR: '2',
          LIMITES_CLAVE: CLAVE.toString('base64'),
        },
        async function () {
          const primera = await crearInstancia();
          const segunda = await crearInstancia();
          const wifi = '203.0.113.50';
          function solicitar(app: NestExpressApplication, ip: string, correo: string) {
            return peticionCentral(app, 'post', '/api/seguridad/restablecimiento')
              .set('X-Forwarded-For', ip)
              .send({ codigoEmpresa, correo });
          }
          const porCuenta: Record<string, request.Response[]> = {};
          for (const correo of [existente, 'no.existe@ejemplo.test']) {
            porCuenta[correo] = [
              await solicitar(primera, wifi, correo),
              await solicitar(segunda, wifi, ` ${correo.toUpperCase()} `),
              await solicitar(primera, wifi, correo),
            ];
          }
          const [reales, inventadas] = Object.values(porCuenta);
          expect(estados(reales)).toEqual([202, 202, 429]);
          expect(estados(inventadas)).toEqual([202, 202, 429]);
          expect(reales[0].body).toEqual(inventadas[0].body);
          expect(
            [reales[2], inventadas[2]].map(function (respuesta) {
              return (respuesta.body as { message: string }).message.replace(/\d+ segundos?/, 'N');
            }),
          ).toEqual(Array(2).fill('Demasiados intentos. Intenta de nuevo en N.'));
          expect((await solicitar(segunda, '203.0.113.51', existente)).status).toBe(429);

          expect((await solicitar(primera, wifi, 'tercera@ejemplo.test')).status).toBe(202);
          expect((await solicitar(primera, wifi, 'cuarta@ejemplo.test')).status).toBe(202);
          const porIp = await solicitar(primera, wifi, 'quinta@ejemplo.test');
          expect(porIp.status).toBe(429);

          const { rows } = await poolPropietario().query<{ clave_hash: string }>(
            'SELECT clave_hash FROM limites_plataforma',
          );
          const guardadas = rows.map(function (fila) {
            return fila.clave_hash;
          });
          const clave = claveDeOperacion('restablecimiento', wifi);
          expect(guardadas).toContain(huellaDeClave(clave, CLAVE));
          expect(guardadas).not.toContain(huellaDeClave(clave, null));
        },
      );
    }, 60_000);

    it('con sesión cuenta por la cuenta, no por lo que envíe', async function () {
      await conVariables(
        { LIMITE_OPERACION_CREDENCIALES_PROPIAS_POR_IDENTIFICADOR: '2' },
        async function () {
          const app = await crearInstancia();
          async function entrar(telefono: string) {
            const respuesta = await request(app.getHttpServer())
              .post('/api/seguridad/iniciar-sesion')
              .set('Host', hostDeEmpresa('principal'))
              .send({ telefono, contrasena: process.env.SEMILLA_DUENO_CONTRASENA })
              .expect(200);
            return (respuesta.body as { tokenAcceso: string }).tokenAcceso;
          }
          function cambiar(token: string) {
            return request(app.getHttpServer())
              .put('/api/seguridad/perfil/contrasena')
              .set('Host', hostDeEmpresa('principal'))
              .set('Authorization', `Bearer ${token}`)
              .send({ sub: 1, empresaId: 1 });
          }
          const una = await entrar('3000000001');
          const otra = await entrar('3000000002');
          expect(estados([await cambiar(una), await cambiar(una), await cambiar(una)])).toEqual([
            400, 400, 429,
          ]);
          expect((await cambiar(otra)).status).toBe(400);
        },
      );
    }, 60_000);

    it('detrás de un proxy de confianza vale la IP que él agrega; sin él, X-Forwarded-For se ignora', async function () {
      await conVariables({ CONFIAR_PROXY: 'loopback' }, async function () {
        const app = await crearInstancia();
        const falsas = [];
        for (let vez = 0; vez <= UMBRAL; vez += 1) {
          falsas.push(await pedir(app, `198.51.100.${vez}, 203.0.113.60`));
        }
        expect(bloqueadas(falsas)).toBe(1);
        expect((await pedir(app, '198.51.100.1, 203.0.113.61')).status).toBe(400);
      });
      await poolPropietario().query('DELETE FROM limites_plataforma');
      await conVariables({ CONFIAR_PROXY: '10.0.0.1' }, async function () {
        const app = await crearInstancia();
        const directas = [];
        for (let vez = 0; vez <= UMBRAL; vez += 1) {
          directas.push(await pedir(app, `203.0.113.${100 + vez}`));
        }
        expect(bloqueadas(directas)).toBe(1);
      });
    }, 60_000);

    it('el límite general se comparte entre instancias, y sin el almacén responde 503 con una alerta', async function () {
      await conVariables(
        { LIMITE_GENERAL_ALMACEN: 'postgresql', LIMITE_PETICIONES_POR_MINUTO: '6' },
        async function () {
          const primera = await crearInstancia();
          const segunda = await crearInstancia();
          const respuestas = await Promise.all(
            Array.from({ length: 20 }, function (_vacio, indice) {
              return request((indice % 2 === 0 ? primera : segunda).getHttpServer())
                .get('/api/salud')
                .set('X-Forwarded-For', '203.0.113.70');
            }),
          );
          expect(bloqueadas(respuestas)).toBe(14);
          await request(primera.getHttpServer())
            .get('/api/salud')
            .set('X-Forwarded-For', '203.0.113.71')
            .expect(200);

          const caida = new ConexionPlataformaService({
            get: function () {
              return undefined;
            },
          } as unknown as ConfigService);
          const sinAlmacen = await crearInstancia(new AlmacenLimitesPostgresql(caida));
          const lineas: string[] = [];
          const alerta = jest.spyOn(Logger.prototype, 'error').mockImplementation(function (linea) {
            lineas.push(String(linea));
          });
          try {
            await request(sinAlmacen.getHttpServer())
              .get('/api/salud')
              .set('X-Forwarded-For', '203.0.113.72')
              .expect(503);
          } finally {
            alerta.mockRestore();
          }
          expect(lineas).toHaveLength(1);
          expect(JSON.parse(lineas[0])).toMatchObject({
            alerta: 'limitador_no_disponible',
            limite: 'general',
          });
          expect(lineas[0]).not.toContain('203.0.113');
        },
      );
    }, 60_000);
  });

  describe('esperas de PostgreSQL (D218)', function () {
    const ESPERA = 400;
    const HOLGURA = 900;

    function configuracion(url: string): ConfigService {
      const valores: Record<string, string> = {
        DATABASE_URL_PLATAFORMA: url,
        POSTGRES_ESPERA_CONEXION_MS: String(ESPERA),
        LIMITES_ESPERA_OPERACION_MS: String(ESPERA),
      };
      return {
        get: function (variable: string) {
          return valores[variable];
        },
      } as unknown as ConfigService;
    }

    async function duracionDelFallo(operacion: () => Promise<unknown>): Promise<number> {
      const inicio = Date.now();
      await expect(operacion()).rejects.toThrow();
      return Date.now() - inicio;
    }

    const URL_REAL = process.env.DATABASE_URL_PLATAFORMA as string;

    it('un conteo bloqueado por otra transacción se corta, y después vuelve a funcionar', async function () {
      const conexion = new ConexionLimitesService(configuracion(URL_REAL));
      const almacen = new AlmacenLimitesPostgresql(conexion);
      const cliente = await poolPropietario().connect();
      try {
        expect((await almacen.contar('espera:bloqueo', 60_000)).total).toBe(1);
        await cliente.query('BEGIN');
        await cliente.query('SELECT 1 FROM limites_plataforma WHERE clave_hash = $1 FOR UPDATE', [
          hashDeClave('espera:bloqueo'),
        ]);
        const duracion = await duracionDelFallo(function () {
          return almacen.contar('espera:bloqueo', 60_000);
        });
        expect(duracion).toBeGreaterThanOrEqual(ESPERA - 50);
        expect(duracion).toBeLessThan(ESPERA + HOLGURA);
        await cliente.query('ROLLBACK');
        expect((await almacen.contar('espera:bloqueo', 60_000)).total).toBe(2);
      } finally {
        await cliente.query('ROLLBACK');
        cliente.release();
        await conexion.onModuleDestroy();
      }
    }, 20_000);

    it('una red que deja de responder no deja esperando, ni al conectar ni a mitad de una consulta', async function () {
      const destino = new URL(URL_REAL);
      let congelada = false;
      const sockets = new Set<Socket>();
      const proxy = createServer(function (entrante) {
        const saliente = connect(Number(destino.port || 5432), destino.hostname);
        for (const [origen, fin] of [
          [entrante, saliente],
          [saliente, entrante],
        ]) {
          sockets.add(origen);
          origen.on('data', function (datos) {
            if (!congelada) {
              fin.write(datos);
            }
          });
          origen.on('error', function () {
            return undefined;
          });
          origen.on('close', function () {
            fin.destroy();
          });
        }
      });
      await new Promise<void>(function (listo) {
        proxy.listen(0, '127.0.0.1', listo);
      });
      const url = new URL(URL_REAL);
      url.hostname = '127.0.0.1';
      url.port = String((proxy.address() as AddressInfo).port);
      const conexion = new ConexionLimitesService(configuracion(url.toString()));
      const almacen = new AlmacenLimitesPostgresql(conexion);
      try {
        expect((await almacen.contar('espera:red', 60_000)).total).toBe(1);
        congelada = true;
        for (let vez = 0; vez < 2; vez += 1) {
          expect(
            await duracionDelFallo(function () {
              return almacen.contar('espera:red', 60_000);
            }),
          ).toBeLessThan(ESPERA + HOLGURA);
        }
        congelada = false;
        expect((await almacen.contar('espera:red', 60_000)).total).toBeGreaterThanOrEqual(2);
      } finally {
        for (const socket of sockets) {
          socket.destroy();
        }
        await conexion.onModuleDestroy();
        await new Promise(function (listo) {
          proxy.close(listo);
        });
      }
    }, 20_000);

    it('el pool principal espera lo configurado por una conexión libre, pero no corta consultas largas', async function () {
      const conexion = new ConexionPlataformaService(configuracion(URL_REAL));
      function dormir(segundos: number) {
        return conexion.ejecutar(function (cliente) {
          return cliente.$queryRaw`SELECT pg_sleep(${segundos}::float8)::text`;
        });
      }
      try {
        await expect(dormir((ESPERA * 2) / 1000)).resolves.toBeDefined();
        const ocupadas = Array.from({ length: 10 }, function () {
          return dormir((ESPERA * 4) / 1000);
        });
        const duracion = await duracionDelFallo(function () {
          return dormir(0);
        });
        expect(duracion).toBeLessThan(ESPERA + HOLGURA);
        await expect(Promise.all(ocupadas)).resolves.toHaveLength(10);
      } finally {
        await conexion.onModuleDestroy();
      }
    }, 20_000);
  });
});
