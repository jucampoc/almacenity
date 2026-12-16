import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import { peticionCentral } from './cuentas-e2e';
import { poolPropietario } from './propietario';
import { crearProxyPostgresql, type ProxyPostgresql } from './proxy-postgresql';

const RED_MS = 15_100;

async function enCurso(marca: string): Promise<number> {
  const { rows } = await poolPropietario().query<{ total: number }>(
    `SELECT count(*)::int AS total FROM pg_stat_activity
     WHERE state <> 'idle' AND pid <> pg_backend_pid() AND query LIKE $1`,
    [`%${marca}%`],
  );
  return rows[0].total;
}

async function esperarSinConsultas(marca: string): Promise<void> {
  for (let vez = 0; vez < 40 && (await enCurso(marca)) > 0; vez += 1) {
    await new Promise(function (listo) {
      setTimeout(listo, 50);
    });
  }
  expect(await enCurso(marca)).toBe(0);
}

describe('salud de la api (D220, e2e)', function () {
  const anteriores: Record<string, string | undefined> = {};
  let proxy: ProxyPostgresql;
  let app: NestExpressApplication;

  beforeAll(async function () {
    proxy = await crearProxyPostgresql(process.env.DATABASE_URL as string);
    const variables = {
      DATABASE_URL: proxy.url(process.env.DATABASE_URL as string),
      DATABASE_URL_PLATAFORMA: proxy.url(process.env.DATABASE_URL_PLATAFORMA as string),
      LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
      LIMITE_GENERAL_ALMACEN: 'postgresql',
      LIMITES_ESPERA_OPERACION_MS: '500',
      POSTGRES_ESPERA_CONEXION_MS: '500',
      LIMITE_PETICIONES_POR_MINUTO: '5',
      CONFIAR_PROXY: '1',
    };
    for (const [variable, valor] of Object.entries(variables)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  afterAll(async function () {
    await app.close();
    await proxy.cerrar();
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  function consultar(ruta: string) {
    return request(app.getHttpServer()).get(ruta).set('X-Forwarded-For', '203.0.113.90');
  }

  async function disponibilidadSinMemoria() {
    await new Promise(function (listo) {
      setTimeout(listo, 1100);
    });
    return consultar('/api/salud/disponibilidad');
  }

  it('con PostgreSQL activo las dos responden 200, sin gastar el límite general', async function () {
    for (let vez = 0; vez < 8; vez += 1) {
      await consultar('/api/salud/vida').expect(200, { estado: 'vivo' });
      const respuesta = await consultar('/api/salud/disponibilidad').expect(200);
      expect(respuesta.body).toEqual({
        estado: 'disponible',
        dependencias: { baseDatos: 'disponible', limites: 'disponible' },
      });
      expect(respuesta.headers['cache-control']).toBe('no-store');
    }
  });

  it.each(['cortar', 'congelar'] as const)(
    'al %s la conexión la vida sigue, la disponibilidad y lo protegido responden 503, y todo se recupera',
    async function (caida) {
      proxy[caida]();
      const inicio = Date.now();
      const caido = await disponibilidadSinMemoria();
      expect(Date.now() - inicio).toBeLessThan(1100 + 500 + 900);
      expect(caido.status).toBe(503);
      expect(caido.body).toEqual({
        estado: 'no_disponible',
        dependencias: { baseDatos: 'no_disponible', limites: 'no_disponible' },
      });
      await consultar('/api/salud/vida').expect(200);
      const protegida = await peticionCentral(app, 'post', '/api/seguridad/entrada').send({});
      expect(protegida.status).toBe(503);
      expect(JSON.stringify([caido.body, protegida.body])).not.toContain('postgres');

      proxy.restaurar();
      expect((await disponibilidadSinMemoria()).status).toBe(200);
    },
    30_000,
  );
});

describe('tiempos de las consultas (D222, e2e)', function () {
  function configuracion(url: string, consultaMs = 400): ConfigService {
    const valores: Record<string, string> = {
      DATABASE_URL: url,
      DATABASE_URL_PLATAFORMA: url,
      POSTGRES_ESPERA_CONEXION_MS: '1000',
      POSTGRES_ESPERA_CONSULTA_MS: String(consultaMs),
      POSTGRES_ESPERA_RED_MS: String(RED_MS),
      CONTEXTO_EMPRESA_ESTRICTO: 'true',
    };
    return {
      get: function (variable: string) {
        return valores[variable];
      },
      getOrThrow: function (variable: string) {
        return valores[variable];
      },
    } as unknown as ConfigService;
  }

  function dormir(servicio: PrismaService, marca: string, segundos: number, esperaMs?: number) {
    return servicio.fueraDeEmpresa(
      'salud',
      function (cliente) {
        return cliente.$queryRawUnsafe(`SELECT pg_sleep(${segundos})::text /* ${marca} */`);
      },
      esperaMs,
    );
  }

  it('cada forma de consultar se cancela en PostgreSQL y devuelve su conexión', async function () {
    const marca = `corte_${randomBytes(4).toString('hex')}`;
    const servicio = new PrismaService(configuracion(process.env.DATABASE_URL as string));
    const plataforma = new ConexionPlataformaService(
      configuracion(process.env.DATABASE_URL_PLATAFORMA as string),
    );
    const formas: [string, () => Promise<unknown>][] = [
      [
        'fuera de una transacción',
        function () {
          return dormir(servicio, marca, 30);
        },
      ],
      [
        'por lotes',
        function () {
          return servicio.$transaction([
            servicio.$executeRaw`SELECT set_config('statement_timeout', '400', true)`,
            servicio.$queryRawUnsafe(`SELECT pg_sleep(30)::text /* ${marca} */`),
          ]);
        },
      ],
      [
        'del panel de plataforma',
        function () {
          return plataforma.ejecutar(function (cliente) {
            return cliente.$queryRawUnsafe(`SELECT pg_sleep(30)::text /* ${marca} */`);
          });
        },
      ],
    ];
    try {
      for (const [, operacion] of formas) {
        const inicio = Date.now();
        await expect(operacion()).rejects.toThrow();
        expect(Date.now() - inicio).toBeLessThan(2500);
        await esperarSinConsultas(marca);
      }
      await expect(
        Promise.all(
          Array.from({ length: 12 }, function () {
            return dormir(servicio, marca, 30);
          }),
        ),
      ).rejects.toThrow();
      await esperarSinConsultas(marca);
      await expect(dormir(servicio, marca, 0)).resolves.toBeDefined();
      expect(servicio.pool.waitingCount).toBe(0);
      for (let vez = 0; vez < 40 && servicio.pool.idleCount < servicio.pool.totalCount; vez += 1) {
        await new Promise(function (listo) {
          setTimeout(listo, 50);
        });
      }
      expect(servicio.pool.idleCount).toBe(servicio.pool.totalCount);
    } finally {
      await servicio.onModuleDestroy();
      await plataforma.onModuleDestroy();
    }
  }, 40_000);

  it('una transacción que se pasa de su tiempo no sigue ejecutándose en PostgreSQL', async function () {
    const marca = `tx_${randomBytes(4).toString('hex')}`;
    const servicio = new PrismaService(configuracion(process.env.DATABASE_URL as string));
    try {
      await expect(
        servicio.enTransaccionFueraDeEmpresa(
          'salud',
          function (tx) {
            return tx.$queryRawUnsafe(`SELECT pg_sleep(30)::text /* ${marca} */`);
          },
          { timeout: 500 },
        ),
      ).rejects.toThrow();
      await esperarSinConsultas(marca);
    } finally {
      await servicio.onModuleDestroy();
    }
  }, 20_000);

  it('el corte no es global: una operación puede pedir más tiempo y las conexiones no lo heredan', async function () {
    const marca = `larga_${randomBytes(4).toString('hex')}`;
    const servicio = new PrismaService(configuracion(process.env.DATABASE_URL as string));
    try {
      await expect(dormir(servicio, marca, 1, 3000)).resolves.toBeDefined();
      await dormir(servicio, marca, 0);
      const { rows } = await servicio.pool.query<{ statement_timeout: string }>(
        'SHOW statement_timeout',
      );
      expect(rows[0].statement_timeout).toBe('0');
    } finally {
      await servicio.onModuleDestroy();
    }
  }, 20_000);

  it('si la red muere a mitad de una consulta, la conexión se cierra y el pool se recupera', async function () {
    const marca = `red_${randomBytes(4).toString('hex')}`;
    const proxy = await crearProxyPostgresql(process.env.DATABASE_URL as string);
    const servicio = new PrismaService(
      configuracion(proxy.url(process.env.DATABASE_URL as string), 1500),
    );
    try {
      await dormir(servicio, marca, 0);
      const enVuelo = expect(dormir(servicio, marca, 1)).rejects.toThrow();
      await new Promise(function (listo) {
        setTimeout(listo, 300);
      });
      proxy.congelar();
      await enVuelo;
      await esperarSinConsultas(marca);
      await new Promise(function (listo) {
        setTimeout(listo, RED_MS + 500);
      });
      expect(servicio.pool.totalCount).toBe(0);
      proxy.restaurar();
      await expect(dormir(servicio, marca, 0)).resolves.toBeDefined();
    } finally {
      await servicio.onModuleDestroy();
      await proxy.cerrar();
    }
  }, 40_000);
});
