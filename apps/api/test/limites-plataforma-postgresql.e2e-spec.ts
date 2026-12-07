import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import {
  AlmacenLimitesPostgresql,
  hashDeClave,
} from './../src/plataforma/limites/almacen-limites-postgresql';
import { PurgaLimitesPlataformaService } from './../src/plataforma/limites/purga-limites-plataforma.service';
import {
  claveDeIdentificador,
  claveDeIp,
  VENTANA_FALLOS_PLATAFORMA_MS,
} from './../src/plataforma/limites/reglas-limites';
import { claveDeEnlaces } from './../src/seguridad/enlaces/reglas-limites-enlaces';
import { datosActivacion } from './cuentas-e2e';
import {
  HOST_CENTRAL_E2E,
  HOST_PLATAFORMA_E2E,
  ORIGEN_CENTRAL_E2E,
  ORIGEN_PLATAFORMA_E2E,
  hostDeEmpresa,
} from './dominio-e2e';
import { poolPropietario } from './propietario';

const FRASE = 'frase de acceso con límites compartidos e2e';
const FALLOS_POR_IP = 5;
const HOST_EMPRESA = hostDeEmpresa('principal');
const PRIVILEGIO_INSUFICIENTE = '42501';
const PARAMETRO_INVALIDO = '22023';
const VENTANA_COORDINADA_MS = 60000;
const FUNCION_VIGENTE = 'public.registrar_fallos_limites_plataforma';
const FUNCION_ANTERIOR = 'pg_temp.registrar_fallos_anterior';
const ESPERA_ENTRE_TRANSACCIONES = 'SELECT pg_sleep(0.05)';
const FUNCIONES = [
  'borrar_limite_plataforma(text)',
  'consultar_limites_plataforma(text[])',
  'purgar_limites_plataforma(integer)',
  'registrar_fallos_limites_plataforma(text[],integer)',
];

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

function usuarioDe(variable: string): string {
  return decodeURIComponent(new URL(urlDe(variable)).username);
}

function configuracionPlataforma(): ConfigService {
  return {
    get: function (variable: string) {
      return variable === 'DATABASE_URL_PLATAFORMA' ? urlDe(variable) : undefined;
    },
  } as unknown as ConfigService;
}

interface Fila {
  clave_hash: string;
  fallos: number;
}

async function filas(): Promise<Fila[]> {
  const { rows } = await poolPropietario().query<Fila>(
    'SELECT clave_hash, fallos FROM limites_plataforma ORDER BY clave_hash',
  );
  return rows;
}

async function fallosDe(clave: string): Promise<number | null> {
  const { rows } = await poolPropietario().query<{ fallos: number }>(
    'SELECT fallos FROM limites_plataforma WHERE clave_hash = $1',
    [hashDeClave(clave)],
  );
  return rows[0]?.fallos ?? null;
}

interface FilaCoordinada {
  fallos: number;
  inicio: Date;
  ultimo: Date;
  vence_en: Date;
  ordenada: boolean;
  ventana_exacta: boolean;
}

interface ResultadoCarrera {
  codigo: string | undefined;
  ultimoDeLaPrimera: Date;
}

function sqlFuncionAnterior(): string {
  const sql = readFileSync(
    join(
      __dirname,
      '..',
      'prisma',
      'migrations',
      '20270106120000_limites_plataforma',
      'migration.sql',
    ),
    'utf8',
  );
  const encabezado = 'CREATE FUNCTION "registrar_fallos_limites_plataforma"';
  const inicio = sql.indexOf(encabezado);
  const fin = sql.indexOf('$$;', inicio) + 3;
  return sql
    .slice(inicio, fin)
    .replace(encabezado, 'CREATE FUNCTION pg_temp."registrar_fallos_anterior"');
}

async function abrirSesion(funcion: string): Promise<pg.Client> {
  const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL_MIGRACIONES') });
  await cliente.connect();
  if (funcion === FUNCION_ANTERIOR) {
    await cliente.query(sqlFuncionAnterior());
  }
  return cliente;
}

async function pidDe(cliente: pg.Client): Promise<number> {
  const { rows } = await cliente.query<{ pid: number }>('SELECT pg_backend_pid() AS "pid"');
  return rows[0].pid;
}

async function esperarBloqueo(pid: number): Promise<void> {
  for (let intento = 0; intento < 500; intento += 1) {
    const { rows } = await poolPropietario().query<{ espera: string | null }>(
      'SELECT wait_event_type AS "espera" FROM pg_stat_activity WHERE pid = $1',
      [pid],
    );
    if (rows[0]?.espera === 'Lock') {
      return;
    }
    await new Promise(function (resolver) {
      setTimeout(resolver, 10);
    });
  }
  throw new Error('La transacción que debía esperar el bloqueo nunca llegó a esperarlo');
}

async function filaCoordinada(clave: string): Promise<FilaCoordinada> {
  const { rows } = await poolPropietario().query<FilaCoordinada>(
    `SELECT fallos, inicio, ultimo, vence_en, inicio <= ultimo AS "ordenada",
            vence_en - inicio = make_interval(secs => $2::integer / 1000.0) AS "ventana_exacta"
     FROM limites_plataforma WHERE clave_hash = $1`,
    [hashDeClave(clave), VENTANA_COORDINADA_MS],
  );
  return rows[0];
}

async function carreraCoordinada(funcion: string, clave: string): Promise<ResultadoCarrera> {
  const primera = await abrirSesion(funcion);
  const segunda = await abrirSesion(funcion);
  const llamada = `SELECT ${funcion}($1::text[], $2::integer)`;
  const parametros = [[hashDeClave(clave)], VENTANA_COORDINADA_MS];
  try {
    const pidSegunda = await pidDe(segunda);
    await segunda.query('BEGIN');
    await segunda.query('SELECT now()');
    await primera.query(ESPERA_ENTRE_TRANSACCIONES);
    await primera.query('BEGIN');
    await primera.query(llamada, parametros);
    const { rows } = await primera.query<{ ultimo: Date }>(
      'SELECT ultimo FROM limites_plataforma WHERE clave_hash = $1',
      [hashDeClave(clave)],
    );
    const espera = segunda.query(llamada, parametros).then(
      function () {
        return undefined;
      },
      function (error: DatabaseError) {
        return error;
      },
    );
    await esperarBloqueo(pidSegunda);
    await primera.query('COMMIT');
    const error = await espera;
    await segunda.query(error ? 'ROLLBACK' : 'COMMIT');
    return { codigo: error?.code, ultimoDeLaPrimera: rows[0].ultimo };
  } finally {
    await Promise.all([primera.end(), segunda.end()]);
  }
}

async function sembrarVentana(clave: string, inicioHace: string, venceHace: string, fallos = 3) {
  await poolPropietario().query(
    `INSERT INTO limites_plataforma (clave_hash, fallos, inicio, ultimo, vence_en)
     VALUES ($1, $2, now() - $3::interval, now() - $3::interval, now() - $4::interval)`,
    [hashDeClave(clave), fallos, inicioHace, venceHace],
  );
}

async function codigoDe(cliente: pg.Client, sentencia: string): Promise<string | undefined> {
  await cliente.query('SAVEPOINT intento');
  try {
    await cliente.query(sentencia);
    await cliente.query('RELEASE SAVEPOINT intento');
    return undefined;
  } catch (error) {
    await cliente.query('ROLLBACK TO SAVEPOINT intento');
    return (error as DatabaseError).code;
  }
}

describe('Almacén compartido de límites de plataforma en PostgreSQL (e2e)', function () {
  let app: NestExpressApplication;
  let segunda: NestExpressApplication;
  let conexion: ConexionPlataformaService;
  let almacen: AlmacenLimitesPostgresql;
  let plataforma: pg.Pool;
  let hashFrase: string;
  let ipFalsa = 0;

  async function crearApp() {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const aplicacion = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(aplicacion);
    await aplicacion.init();
    return aplicacion;
  }

  async function crearOperador(): Promise<string> {
    const correo = `limites.pg.${randomBytes(6).toString('hex')}@prueba.co`;
    await poolPropietario().query(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, actualizado_en)
       VALUES ('Operador límites compartidos', $1, $2, now(), now())`,
      [correo, hashFrase],
    );
    return correo;
  }

  function iniciar(
    correo: string,
    contrasena: string,
    aplicacion: NestExpressApplication,
    ip: string,
  ) {
    return request(aplicacion.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('X-Forwarded-For', ip)
      .send({ correo, contrasena });
  }

  function otraIp(): string {
    ipFalsa += 1;
    return `10.9.${Math.floor(ipFalsa / 250)}.${ipFalsa % 250}`;
  }

  beforeAll(async function () {
    process.env.LIMITES_PLATAFORMA_ALMACEN = 'postgresql';
    process.env.PLATAFORMA_FALLOS_POR_IP = String(FALLOS_POR_IP);
    process.env.CONFIAR_PROXY = '1';
    hashFrase = await hashearContrasena(FRASE);
    app = await crearApp();
    segunda = await crearApp();
    conexion = new ConexionPlataformaService(configuracionPlataforma());
    almacen = new AlmacenLimitesPostgresql(conexion);
    plataforma = new pg.Pool({ connectionString: urlDe('DATABASE_URL_PLATAFORMA'), max: 2 });
  });

  beforeEach(async function () {
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterAll(async function () {
    process.env.LIMITES_PLATAFORMA_ALMACEN = 'memoria';
    delete process.env.PLATAFORMA_FALLOS_POR_IP;
    delete process.env.CONFIAR_PROXY;
    await poolPropietario().query('DELETE FROM limites_plataforma');
    await Promise.all([app.close(), segunda.close(), conexion.onModuleDestroy(), plataforma.end()]);
  });

  it('las funciones son SECURITY DEFINER del dueño, con search_path fijo y referencias calificadas', async function () {
    const { rows } = await poolPropietario().query<{
      propietario: string;
      definidor: boolean;
      configuracion: string[];
      fuente: string;
    }>(
      `SELECT pg_get_userbyid(p.proowner)::text AS "propietario", p.prosecdef AS "definidor",
              p.proconfig AS "configuracion", p.prosrc AS "fuente"
       FROM pg_proc p WHERE p.oid = ANY ($1::regprocedure[])`,
      [
        FUNCIONES.map(function (firma) {
          return `public.${firma}`;
        }),
      ],
    );

    expect(rows).toHaveLength(FUNCIONES.length);
    for (const funcion of rows) {
      expect(funcion).toMatchObject({
        propietario: usuarioDe('DATABASE_URL_MIGRACIONES'),
        definidor: true,
        configuracion: ['search_path=pg_catalog, pg_temp'],
      });
      expect(funcion.fuente).not.toMatch(/\bEXECUTE\b/i);
      const referencias = funcion.fuente.match(/(?:public\.)?"limites_plataforma"/g) ?? [];
      expect(referencias.length).toBeGreaterThan(0);
      for (const referencia of referencias) {
        expect(referencia.startsWith('public.')).toBe(true);
      }
    }
  });

  it('solo el dueño y el rol de plataforma ejecutan las funciones; la API y el aprovisionamiento reciben 42501', async function () {
    const acl = await poolPropietario().query<{ firma: string; rol: string }>(
      `SELECT p.oid::regprocedure::text AS "firma",
              CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END AS "rol"
       FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
       WHERE p.oid = ANY ($1::regprocedure[]) AND a.privilege_type = 'EXECUTE'
       ORDER BY 1, 2`,
      [
        FUNCIONES.map(function (firma) {
          return `public.${firma}`;
        }),
      ],
    );
    const esperados = FUNCIONES.flatMap(function (firma) {
      return [usuarioDe('DATABASE_URL_MIGRACIONES'), usuarioDe('DATABASE_URL_PLATAFORMA')]
        .sort()
        .map(function (rol) {
          return { firma, rol };
        });
    });
    expect(acl.rows).toEqual(esperados);

    const codigos: Record<string, (string | undefined)[]> = {};
    for (const variable of ['DATABASE_URL', 'DATABASE_URL_OPERADORES_ADMIN']) {
      const cliente = new pg.Client({ connectionString: urlDe(variable) });
      await cliente.connect();
      try {
        await cliente.query('BEGIN');
        codigos[variable] = [];
        for (const sentencia of [
          "SELECT * FROM public.consultar_limites_plataforma(ARRAY[repeat('a', 64)])",
          "SELECT public.registrar_fallos_limites_plataforma(ARRAY[repeat('a', 64)], 60000)",
          "SELECT public.borrar_limite_plataforma(repeat('a', 64))",
          'SELECT public.purgar_limites_plataforma(10)',
        ]) {
          codigos[variable].push(await codigoDe(cliente, sentencia));
        }
      } finally {
        await cliente.query('ROLLBACK');
        await cliente.end();
      }
    }
    expect(codigos).toEqual({
      DATABASE_URL: Array(4).fill(PRIVILEGIO_INSUFICIENTE),
      DATABASE_URL_OPERADORES_ADMIN: Array(4).fill(PRIVILEGIO_INSUFICIENTE),
    });
  });

  it('ningún rol de la aplicación tiene privilegios sobre la tabla y el acceso directo responde 42501', async function () {
    const acl = await poolPropietario().query<{ rol: string }>(
      `SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END AS "rol"
       FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
       WHERE c.oid = 'public.limites_plataforma'::regclass AND a.grantee <> c.relowner`,
    );
    expect(acl.rows).toEqual([]);

    const sentencias = [
      'SELECT * FROM limites_plataforma',
      `INSERT INTO limites_plataforma (clave_hash, fallos, inicio, ultimo, vence_en)
       VALUES (repeat('b', 64), 1, now(), now(), now() + interval '1 minute')`,
      'UPDATE limites_plataforma SET fallos = 1',
      'DELETE FROM limites_plataforma',
    ];
    const codigos: Record<string, (string | undefined)[]> = {};
    for (const variable of [
      'DATABASE_URL',
      'DATABASE_URL_PLATAFORMA',
      'DATABASE_URL_OPERADORES_ADMIN',
    ]) {
      const cliente = new pg.Client({ connectionString: urlDe(variable) });
      await cliente.connect();
      try {
        await cliente.query('BEGIN');
        codigos[variable] = [];
        for (const sentencia of sentencias) {
          codigos[variable].push(await codigoDe(cliente, sentencia));
        }
      } finally {
        await cliente.query('ROLLBACK');
        await cliente.end();
      }
    }
    expect(codigos).toEqual({
      DATABASE_URL: Array(4).fill(PRIVILEGIO_INSUFICIENTE),
      DATABASE_URL_PLATAFORMA: Array(4).fill(PRIVILEGIO_INSUFICIENTE),
      DATABASE_URL_OPERADORES_ADMIN: Array(4).fill(PRIVILEGIO_INSUFICIENTE),
    });
  });

  it.each([
    ['consultar sin claves', 'SELECT * FROM public.consultar_limites_plataforma($1::text[])', [[]]],
    [
      'consultar una clave en claro',
      'SELECT * FROM public.consultar_limites_plataforma($1::text[])',
      [['plataforma:ip:10.0.0.1']],
    ],
    [
      'consultar más de 8 claves',
      'SELECT * FROM public.consultar_limites_plataforma($1::text[])',
      [Array(9).fill('a'.repeat(64))],
    ],
    [
      'registrar una clave en claro',
      'SELECT public.registrar_fallos_limites_plataforma($1::text[], 60000)',
      [['plataforma:correo:a@b.co']],
    ],
    [
      'registrar con una ventana menor de un segundo',
      'SELECT public.registrar_fallos_limites_plataforma($1::text[], 999)',
      [['a'.repeat(64)]],
    ],
    [
      'registrar con una ventana mayor de un día',
      'SELECT public.registrar_fallos_limites_plataforma($1::text[], 86400001)',
      [['a'.repeat(64)]],
    ],
    ['borrar una clave en claro', 'SELECT public.borrar_limite_plataforma($1)', ['x']],
    ['borrar sin clave', 'SELECT public.borrar_limite_plataforma($1)', [null]],
  ])('%s responde 22023 sin escribir nada', async function (_caso, sentencia, valores) {
    let codigo: string | undefined;
    try {
      await plataforma.query(sentencia, valores as unknown[]);
    } catch (error) {
      codigo = (error as DatabaseError).code;
    }
    expect(codigo).toBe(PARAMETRO_INVALIDO);
    expect(await filas()).toEqual([]);
  });

  it('guarda solo hashes SHA-256: ni el correo ni la IP aparecen en la tabla', async function () {
    const correo = await crearOperador();
    const ip = otraIp();

    await iniciar(correo, 'contraseña equivocada larga', app, ip).expect(401);

    const guardadas = await filas();
    expect(guardadas).toEqual([
      ...[
        { clave_hash: hashDeClave(claveDeIdentificador('correo', correo)), fallos: 1 },
        { clave_hash: hashDeClave(claveDeIp(ip)), fallos: 1 },
      ].sort(function (a, b) {
        return a.clave_hash < b.clave_hash ? -1 : 1;
      }),
    ]);
    const { rows } = await poolPropietario().query<{ texto: string }>(
      'SELECT row_to_json(l)::text AS "texto" FROM limites_plataforma l',
    );
    for (const fila of rows) {
      expect(fila.texto).not.toContain(correo);
      expect(fila.texto).not.toContain(ip);
    }
  });

  it('dos instancias de la API comparten el contador por IP', async function () {
    const ip = otraIp();
    for (let intento = 1; intento <= FALLOS_POR_IP; intento += 1) {
      const instancia = intento % 2 === 0 ? segunda : app;
      await iniciar(await crearOperador(), 'contraseña equivocada larga', instancia, ip).expect(
        401,
      );
    }
    expect(await fallosDe(claveDeIp(ip))).toBe(FALLOS_POR_IP);

    const correo = await crearOperador();
    const primera = await iniciar(correo, FRASE, app, ip).expect(429);
    expect(Number(primera.headers['retry-after'])).toBeGreaterThan(0);
    await iniciar(correo, FRASE, segunda, ip).expect(429);
    await iniciar(correo, FRASE, segunda, otraIp()).expect(200);
  });

  it('al terminar la ventana según el reloj de la base, la IP vuelve a poder intentar', async function () {
    const ip = otraIp();
    for (let intento = 1; intento <= FALLOS_POR_IP; intento += 1) {
      await iniciar(await crearOperador(), 'contraseña equivocada larga', app, ip).expect(401);
    }
    const correo = await crearOperador();
    await iniciar(correo, FRASE, segunda, ip).expect(429);

    await poolPropietario().query(
      `UPDATE limites_plataforma
       SET inicio = inicio - $1::interval, ultimo = ultimo - $1::interval, vence_en = vence_en - $1::interval`,
      [`${VENTANA_FALLOS_PLATAFORMA_MS + 1000} milliseconds`],
    );

    await iniciar(correo, FRASE, segunda, ip).expect(200);
    await iniciar(await crearOperador(), 'contraseña equivocada larga', app, ip).expect(401);
    expect(await fallosDe(claveDeIp(ip))).toBe(1);
  });

  it('los registros concurrentes no pierden incrementos ni se bloquean en ciclo', async function () {
    const total = 24;
    const llamadas = [];
    for (let indice = 0; indice < total; indice += 1) {
      llamadas.push(
        almacen.registrarFallos(
          indice % 2 === 0
            ? ['concurrencia:a', 'concurrencia:b']
            : ['concurrencia:b', 'concurrencia:a'],
          VENTANA_FALLOS_PLATAFORMA_MS,
        ),
      );
      llamadas.push(almacen.registrarFallos(['concurrencia:c'], VENTANA_FALLOS_PLATAFORMA_MS));
    }
    await Promise.all(llamadas);

    const { registros } = await almacen.consultar([
      'concurrencia:a',
      'concurrencia:b',
      'concurrencia:c',
      'concurrencia:d',
    ]);
    expect(
      registros.map(function (registro) {
        return registro?.fallos ?? null;
      }),
    ).toEqual([total, total, total, null]);
  });

  describe('carreras coordinadas (regresión de limites_plataforma_tiempos_check)', function () {
    it('la versión anterior reproduce la falla cuando la llamada que esperó empezó antes', async function () {
      expect((await carreraCoordinada(FUNCION_ANTERIOR, 'carrera:anterior:nueva')).codigo).toBe(
        '23514',
      );

      await sembrarVentana('carrera:anterior:vencida', '2 hours', '1 hour');
      expect((await carreraCoordinada(FUNCION_ANTERIOR, 'carrera:anterior:vencida')).codigo).toBe(
        '23514',
      );
    });

    it('dos llamadas sobre una clave que no existe: la que espera la creación suma su fallo después', async function () {
      const { codigo, ultimoDeLaPrimera } = await carreraCoordinada(
        FUNCION_VIGENTE,
        'carrera:nueva',
      );

      expect(codigo).toBeUndefined();
      const fila = await filaCoordinada('carrera:nueva');
      expect(fila).toMatchObject({ fallos: 2, ordenada: true, ventana_exacta: true });
      expect(fila.inicio.getTime()).toBe(ultimoDeLaPrimera.getTime());
      expect(fila.ultimo.getTime()).toBeGreaterThanOrEqual(ultimoDeLaPrimera.getTime());
    });

    it('la que espera a que otra reinicie una ventana vencida cuenta en la ventana nueva', async function () {
      await sembrarVentana('carrera:vencida', '2 hours', '1 hour');

      const { codigo, ultimoDeLaPrimera } = await carreraCoordinada(
        FUNCION_VIGENTE,
        'carrera:vencida',
      );

      expect(codigo).toBeUndefined();
      const fila = await filaCoordinada('carrera:vencida');
      expect(fila).toMatchObject({ fallos: 2, ordenada: true, ventana_exacta: true });
      expect(fila.inicio.getTime()).toBe(ultimoDeLaPrimera.getTime());
      expect(fila.ultimo.getTime()).toBeGreaterThanOrEqual(ultimoDeLaPrimera.getTime());
    });

    it('la que espera a que otra actualice una ventana vigente no pierde el incremento ni retrocede ultimo', async function () {
      await sembrarVentana('carrera:vigente', '10 seconds', '-50 seconds');
      const antes = await filaCoordinada('carrera:vigente');

      const { codigo, ultimoDeLaPrimera } = await carreraCoordinada(
        FUNCION_VIGENTE,
        'carrera:vigente',
      );

      expect(codigo).toBeUndefined();
      const fila = await filaCoordinada('carrera:vigente');
      expect(fila).toMatchObject({ fallos: 5, ordenada: true, ventana_exacta: true });
      expect(fila.inicio).toEqual(antes.inicio);
      expect(fila.vence_en).toEqual(antes.vence_en);
      expect(fila.ultimo.getTime()).toBeGreaterThanOrEqual(ultimoDeLaPrimera.getTime());
    });

    it('después de la carrera la purga borra solo la ventana vencida', async function () {
      await carreraCoordinada(FUNCION_VIGENTE, 'carrera:purga');
      await sembrarVentana('carrera:purga:vencida', '2 hours', '1 hour', 1);

      const { rows } = await plataforma.query<{ borradas: number }>(
        'SELECT public.purgar_limites_plataforma(10) AS "borradas"',
      );

      expect(rows[0].borradas).toBe(1);
      expect(await filas()).toEqual([{ clave_hash: hashDeClave('carrera:purga'), fallos: 2 }]);
      expect(await filaCoordinada('carrera:purga')).toMatchObject({
        ordenada: true,
        ventana_exacta: true,
      });
    });
  });

  it('una clave repetida en la misma llamada cuenta una sola vez', async function () {
    await almacen.registrarFallos(['repetida', 'repetida'], VENTANA_FALLOS_PLATAFORMA_MS);
    expect(await fallosDe('repetida')).toBe(1);
  });

  it('la purga borra solo los contadores vencidos y respeta el tamaño del lote', async function () {
    await poolPropietario().query(
      `INSERT INTO limites_plataforma (clave_hash, fallos, inicio, ultimo, vence_en)
       SELECT encode(sha256(convert_to('vencida:' || n, 'UTF8')), 'hex'), 1,
              now() - interval '2 hours', now() - interval '2 hours', now() - interval '1 hour' - n * interval '1 second'
       FROM generate_series(1, 3) AS n`,
    );
    await almacen.registrarFallos(['vigente'], VENTANA_FALLOS_PLATAFORMA_MS);

    const { rows } = await plataforma.query<{ borradas: number }>(
      'SELECT public.purgar_limites_plataforma(2) AS "borradas"',
    );
    expect(rows[0].borradas).toBe(2);
    expect(await filas()).toHaveLength(2);

    const purga = new PurgaLimitesPlataformaService(conexion, configuracionPlataforma());
    expect(await purga.purgar()).toBe(1);
    expect(await filas()).toEqual([{ clave_hash: hashDeClave('vigente'), fallos: 1 }]);
  });

  it('los fallos de inicio de sesión de una empresa no usan este almacén ni cuentan para plataforma', async function () {
    const ip = otraIp();
    await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', HOST_EMPRESA)
      .set('X-Forwarded-For', ip)
      .send({ telefono: '3990192001', contrasena: 'equivocada' })
      .expect(401);

    expect(await filas()).toEqual([]);
    await iniciar(await crearOperador(), FRASE, app, ip).expect(200);
  });

  it('los fallos al activar una cuenta tienen claves propias y no cuentan para plataforma', async function () {
    const ip = otraIp();
    const { rows } = await poolPropietario().query<{ codigo: string }>(
      'SELECT codigo_empresa AS codigo FROM empresas WHERE id = 1',
    );
    await request(app.getHttpServer())
      .post('/api/seguridad/activacion')
      .set('Host', HOST_CENTRAL_E2E)
      .set('Origin', ORIGEN_CENTRAL_E2E)
      .set('X-Forwarded-For', ip)
      .send(datosActivacion({ codigoEmpresa: rows[0].codigo, token: 'B'.repeat(43) }, 'clave-x-1'))
      .expect(400);

    expect(await fallosDe(claveDeEnlaces('invitacion_empleado', 'consumo', 'ip', ip))).toBe(1);
    expect(await fallosDe(claveDeIp(ip))).toBeNull();
    for (let intento = 1; intento <= FALLOS_POR_IP; intento += 1) {
      await iniciar(await crearOperador(), 'contraseña equivocada larga', app, ip).expect(401);
    }
    expect(await fallosDe(claveDeEnlaces('invitacion_empleado', 'consumo', 'ip', ip))).toBe(1);
    expect(await fallosDe(claveDeIp(ip))).toBe(FALLOS_POR_IP);
  });
});
