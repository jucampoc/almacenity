import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import { ConexionPlataformaModule } from './../src/plataforma/conexion/conexion-plataforma.module';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import { ConsumoVerificacionCorreoService } from './../src/plataforma/verificacion-correo/consumo-verificacion-correo.service';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from './../src/plataforma/verificacion-correo/token-verificacion';
import { poolPropietario } from './propietario';

const MENSAJE_SIN_ROLES =
  'Las pruebas e2e necesitan DATABASE_URL, DATABASE_URL_MIGRACIONES, DATABASE_URL_PLATAFORMA y DATABASE_URL_OPERADORES_ADMIN de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
const HASH_CONTRASENA = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWRlLXBydWViYQ$aGFzaC1kZS1wcnVlYmE';
const FUNCION = 'consumir_verificacion_correo_operador(text)';
const PRIVILEGIO_INSUFICIENTE = '42501';

interface Estado {
  verificado: Date | null;
  activo: boolean;
  version: number;
  tokens: { hash: string; usado: Date | null; revocado: Date | null; vence: Date }[];
}

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(MENSAJE_SIN_ROLES);
  }
  return url;
}

function usuarioDe(variable: string): string {
  return decodeURIComponent(new URL(urlDe(variable)).username);
}

function correoUnico(prefijo: string): string {
  return `${prefijo}.${randomBytes(6).toString('hex')}@prueba.co`;
}

async function crearOperador(prefijo: string, activo = true): Promise<number> {
  const { rows } = await poolPropietario().query<{ id: number }>(
    `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, activo, actualizado_en)
     VALUES ('Operador de consumo', $1, $2, $3, now()) RETURNING id`,
    [correoUnico(prefijo), HASH_CONTRASENA, activo],
  );
  return rows[0].id;
}

async function emitirToken(
  operadorId: number,
  opciones: { vencido?: boolean; revocado?: boolean } = {},
): Promise<string> {
  const token = generarTokenVerificacion();
  await poolPropietario().query(
    opciones.vencido
      ? `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en, creado_en)
         VALUES ($1, $2, now() - interval '1 minute', now() - interval '25 hours')`
      : `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
         VALUES ($1, $2, now() + interval '24 hours')`,
    [operadorId, calcularHashToken(token)],
  );
  if (opciones.revocado) {
    await poolPropietario().query(
      'UPDATE verificaciones_correo_operador SET revocado_en = now() WHERE token_hash = $1',
      [calcularHashToken(token)],
    );
  }
  return token;
}

async function estadoDe(operadorId: number): Promise<Estado> {
  const operador = await poolPropietario().query<Omit<Estado, 'tokens'>>(
    `SELECT correo_verificado_en AS "verificado", activo, version_credencial AS "version"
     FROM operadores_plataforma WHERE id = $1`,
    [operadorId],
  );
  const tokens = await poolPropietario().query<Estado['tokens'][number]>(
    `SELECT token_hash AS "hash", usado_en AS "usado", revocado_en AS "revocado", vence_en AS "vence"
     FROM verificaciones_correo_operador WHERE operador_id = $1 ORDER BY id`,
    [operadorId],
  );
  return { ...operador.rows[0], tokens: tokens.rows };
}

async function codigoAlEjecutarCon(variable: string, hash: string): Promise<string | undefined> {
  const cliente = new pg.Client({ connectionString: urlDe(variable) });
  await cliente.connect();
  try {
    await cliente.query('SELECT public.consumir_verificacion_correo_operador($1)', [hash]);
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code;
  } finally {
    await cliente.end();
  }
}

describe('Consumo del token de verificación del correo (e2e)', function () {
  let modulo: TestingModule;
  let conexion: ConexionPlataformaService;
  let servicio: ConsumoVerificacionCorreoService;
  const registros: jest.SpyInstance[] = [];
  const registrado: string[] = [];
  const escrito: string[] = [];

  beforeAll(async function () {
    const base = new URL(urlDe('DATABASE_URL')).pathname;
    for (const variable of [
      'DATABASE_URL_MIGRACIONES',
      'DATABASE_URL_PLATAFORMA',
      'DATABASE_URL_OPERADORES_ADMIN',
    ]) {
      if (new URL(urlDe(variable)).pathname !== base) {
        throw new Error(MENSAJE_SIN_ROLES);
      }
    }
    modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), ConexionPlataformaModule],
      providers: [ConsumoVerificacionCorreoService],
    }).compile();
    await modulo.init();
    conexion = modulo.get(ConexionPlataformaService);
    servicio = modulo.get(ConsumoVerificacionCorreoService);
  });

  beforeEach(function () {
    escrito.length = 0;
    registrado.length = 0;
    function capturar(...argumentos: unknown[]) {
      registrado.push(
        argumentos
          .map(function (argumento) {
            return argumento instanceof Error
              ? `${argumento.message} ${argumento.stack}`
              : JSON.stringify(argumento);
          })
          .join(' '),
      );
    }
    for (const metodo of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      registros.push(jest.spyOn(Logger.prototype, metodo).mockImplementation(capturar));
      registros.push(jest.spyOn(Logger, metodo).mockImplementation(capturar));
    }
    for (const metodo of ['log', 'error', 'warn', 'info', 'debug'] as const) {
      registros.push(jest.spyOn(console, metodo).mockImplementation(capturar));
    }
    for (const flujo of [process.stdout, process.stderr]) {
      registros.push(
        jest.spyOn(flujo, 'write').mockImplementation(function (fragmento: unknown) {
          escrito.push(String(fragmento));
          return true;
        }),
      );
    }
  });

  afterEach(function () {
    for (const registro of registros) {
      registro.mockRestore();
    }
    registros.length = 0;
  });

  afterAll(async function () {
    await modulo.close();
  });

  function sinSecretos(respuestas: unknown[], tokens: string[]) {
    const texto = JSON.stringify(respuestas) + registrado.join('\n') + escrito.join('\n');
    for (const token of tokens) {
      expect(texto).not.toContain(token);
      expect(texto).not.toContain(calcularHashToken(token));
    }
  }

  it('un token válido verifica el correo y queda usado; el segundo consumo falla sin cambios', async function () {
    const operador = await crearOperador('valido');
    const token = await emitirToken(operador);

    const primero = await servicio.consumir(token);
    const trasPrimero = await estadoDe(operador);
    const segundo = await servicio.consumir(token);
    const trasSegundo = await estadoDe(operador);

    expect(primero).toEqual({ verificado: true });
    expect(trasPrimero.verificado).toBeInstanceOf(Date);
    expect(trasPrimero.tokens).toHaveLength(1);
    expect(trasPrimero.tokens[0].usado).toBeInstanceOf(Date);
    expect(trasPrimero.tokens[0].revocado).toBeNull();
    expect(trasPrimero.version).toBe(1);
    expect(segundo).toEqual({ verificado: false });
    expect(trasSegundo).toEqual(trasPrimero);
    expect(registrado).toEqual([]);
    sinSecretos([primero, segundo], [token]);
  });

  it('en consumos concurrentes del mismo token solo uno tiene éxito', async function () {
    const operador = await crearOperador('concurrente');
    const token = await emitirToken(operador);
    const bloqueo = await poolPropietario().connect();
    let resultados: { verificado: boolean }[];
    try {
      await bloqueo.query('BEGIN');
      await bloqueo.query('SELECT 1 FROM operadores_plataforma WHERE id = $1 FOR UPDATE', [
        operador,
      ]);
      const consumos = [0, 1, 2, 3].map(function () {
        return servicio.consumir(token);
      });
      let esperando = 0;
      for (let intento = 0; intento < 200 && esperando < consumos.length; intento += 1) {
        await new Promise(function (resolver) {
          setTimeout(resolver, 25);
        });
        const { rows } = await poolPropietario().query<{ total: number }>(
          'SELECT count(DISTINCT pid)::int AS "total" FROM pg_locks WHERE NOT granted',
        );
        esperando = rows[0].total;
      }
      expect(esperando).toBe(consumos.length);
      await bloqueo.query('COMMIT');
      resultados = await Promise.all(consumos);
    } finally {
      await bloqueo.query('ROLLBACK').catch(function () {
        return undefined;
      });
      bloqueo.release();
    }
    const estado = await estadoDe(operador);

    expect(
      resultados.filter(function (resultado) {
        return resultado.verificado;
      }),
    ).toHaveLength(1);
    expect(estado.verificado).toBeInstanceOf(Date);
    expect(estado.tokens[0].usado).toBeInstanceOf(Date);
    sinSecretos(resultados, [token]);
  }, 20000);

  it('token vencido, revocado, inexistente o de un operador inactivo: mismo resultado genérico y sin cambios', async function () {
    const conVencido = await crearOperador('vencido');
    const vencido = await emitirToken(conVencido, { vencido: true });
    const conRevocado = await crearOperador('revocado');
    const revocado = await emitirToken(conRevocado, { revocado: true });
    const inactivo = await crearOperador('inactivo', false);
    const deInactivo = await emitirToken(inactivo);
    const inexistente = generarTokenVerificacion();
    const operadores = [conVencido, conRevocado, inactivo];
    const antes = await Promise.all(operadores.map(estadoDe));

    const resultados = [];
    for (const token of [vencido, revocado, inexistente, deInactivo]) {
      resultados.push(await servicio.consumir(token));
    }
    const despues = await Promise.all(operadores.map(estadoDe));

    expect(resultados).toEqual([
      { verificado: false },
      { verificado: false },
      { verificado: false },
      { verificado: false },
    ]);
    for (const resultado of resultados) {
      expect(resultado).toBe(resultados[0]);
    }
    expect(despues).toEqual(antes);
    for (const estado of despues) {
      expect(estado.verificado).toBeNull();
      expect(estado.tokens[0].usado).toBeNull();
    }
    expect(registrado).toEqual([]);
    sinSecretos(resultados, [vencido, revocado, inexistente, deInactivo]);
  });

  it('la función rechaza hashes nulos o fuera de formato sin cambiar nada', async function () {
    const operador = await crearOperador('formato');
    const token = await emitirToken(operador);
    const antes = await estadoDe(operador);

    const resultados = await conexion.ejecutar(async function (cliente) {
      const filas = [];
      for (const valor of [
        null,
        '',
        calcularHashToken(token).toUpperCase(),
        `${calcularHashToken(token)}\n`,
        token,
      ]) {
        const [fila] = await cliente.$queryRaw<{ verificado: boolean }[]>`
          SELECT public.consumir_verificacion_correo_operador(${valor}::text) AS "verificado"`;
        filas.push(fila.verificado);
      }
      return filas;
    });

    expect(resultados).toEqual([false, false, false, false, false]);
    expect(await estadoDe(operador)).toEqual(antes);
  });

  it('la función es SECURITY DEFINER del rol de migraciones, con search_path fijo y sin SQL dinámico', async function () {
    const { rows } = await poolPropietario().query<{
      propietario: string;
      propietarioTablas: string[];
      definidor: boolean;
      volatilidad: string;
      lenguaje: string;
      configuracion: string[];
      resultado: string;
      argumentos: string;
      fuente: string;
    }>(
      `SELECT pg_get_userbyid(p.proowner)::text AS "propietario",
              (SELECT array_agg(DISTINCT pg_get_userbyid(c.relowner)::text)
               FROM pg_class c
               WHERE c.oid IN ('operadores_plataforma'::regclass,
                               'verificaciones_correo_operador'::regclass)) AS "propietarioTablas",
              p.prosecdef AS "definidor", p.provolatile::text AS "volatilidad",
              l.lanname::text AS "lenguaje", p.proconfig AS "configuracion",
              pg_get_function_result(p.oid) AS "resultado",
              pg_get_function_identity_arguments(p.oid) AS "argumentos",
              p.prosrc AS "fuente"
       FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
       WHERE p.oid = $1::regprocedure`,
      [`public.${FUNCION}`],
    );
    const [funcion] = rows;

    expect(funcion).toMatchObject({
      propietario: usuarioDe('DATABASE_URL_MIGRACIONES'),
      propietarioTablas: [usuarioDe('DATABASE_URL_MIGRACIONES')],
      definidor: true,
      volatilidad: 'v',
      lenguaje: 'plpgsql',
      configuracion: ['search_path=pg_catalog, pg_temp'],
      resultado: 'boolean',
      argumentos: 'hash_token text',
    });
    expect(funcion.fuente).not.toMatch(/\bEXECUTE\b/i);
    expect(funcion.fuente).not.toMatch(/\bformat\s*\(/i);
    const referencias = funcion.fuente.match(
      /(?:public\.)?"(?:operadores_plataforma|verificaciones_correo_operador)"/g,
    );
    expect(referencias?.length).toBeGreaterThan(0);
    for (const referencia of referencias ?? []) {
      expect(referencia.startsWith('public.')).toBe(true);
    }
  });

  it('solo el rol de plataforma (y su dueño) pueden ejecutarla; PUBLIC, la API y el aprovisionamiento no', async function () {
    const { rows } = await poolPropietario().query<{ rol: string; privilegio: string }>(
      `SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END AS "rol",
              a.privilege_type AS "privilegio"
       FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
       WHERE p.oid = $1::regprocedure
       ORDER BY 1`,
      [`public.${FUNCION}`],
    );
    const ejecutables = await poolPropietario().query<{ rol: string; ejecuta: boolean }>(
      `SELECT r.rolname::text AS "rol", has_function_privilege(r.oid, $1::regprocedure, 'EXECUTE') AS "ejecuta"
       FROM pg_roles r WHERE r.rolname = ANY ($2::text[])
       ORDER BY 1`,
      [
        `public.${FUNCION}`,
        [
          usuarioDe('DATABASE_URL'),
          usuarioDe('DATABASE_URL_PLATAFORMA'),
          usuarioDe('DATABASE_URL_OPERADORES_ADMIN'),
        ],
      ],
    );
    const hash = calcularHashToken(generarTokenVerificacion());

    expect(rows).toEqual(
      [
        { rol: usuarioDe('DATABASE_URL_MIGRACIONES'), privilegio: 'EXECUTE' },
        { rol: usuarioDe('DATABASE_URL_PLATAFORMA'), privilegio: 'EXECUTE' },
      ].sort(function (a, b) {
        return a.rol < b.rol ? -1 : 1;
      }),
    );
    expect(
      Object.fromEntries(
        ejecutables.rows.map(function (fila) {
          return [fila.rol, fila.ejecuta];
        }),
      ),
    ).toEqual({
      [usuarioDe('DATABASE_URL')]: false,
      [usuarioDe('DATABASE_URL_PLATAFORMA')]: true,
      [usuarioDe('DATABASE_URL_OPERADORES_ADMIN')]: false,
    });
    expect(await codigoAlEjecutarCon('DATABASE_URL', hash)).toBe(PRIVILEGIO_INSUFICIENTE);
    expect(await codigoAlEjecutarCon('DATABASE_URL_OPERADORES_ADMIN', hash)).toBe(
      PRIVILEGIO_INSUFICIENTE,
    );
    expect(await codigoAlEjecutarCon('DATABASE_URL_PLATAFORMA', hash)).toBeUndefined();
  });

  it.each([
    [
      'marcar el correo como verificado',
      'UPDATE operadores_plataforma SET correo_verificado_en = now()',
    ],
    ['desactivar operadores', 'UPDATE operadores_plataforma SET activo = false'],
    [
      'crear operadores',
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
       VALUES ('X', 'x@prueba.co', '${HASH_CONTRASENA}', now())`,
    ],
    ['borrar operadores', 'DELETE FROM operadores_plataforma'],
    ['leer tokens', 'SELECT token_hash FROM verificaciones_correo_operador LIMIT 1'],
    ['marcar tokens usados', 'UPDATE verificaciones_correo_operador SET usado_en = now()'],
    [
      'crear tokens',
      `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
       VALUES (1, repeat('d', 64), now() + interval '1 hour')`,
    ],
    ['borrar tokens', 'DELETE FROM verificaciones_correo_operador'],
  ])('el rol de plataforma no puede %s directamente', async function (_caso, sentencia) {
    const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL_PLATAFORMA') });
    await cliente.connect();
    let codigo: string | undefined;
    try {
      await cliente.query('BEGIN');
      await cliente.query(sentencia);
    } catch (error) {
      codigo = (error as DatabaseError).code;
    } finally {
      await cliente.query('ROLLBACK');
      await cliente.end();
    }

    expect(codigo).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  it('el rol de aprovisionamiento sigue sin poder marcar correo_verificado_en', async function () {
    const operador = await crearOperador('aprovisionamiento');
    const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL_OPERADORES_ADMIN') });
    await cliente.connect();
    let codigo: string | undefined;
    try {
      await cliente.query(
        'UPDATE operadores_plataforma SET correo_verificado_en = now() WHERE id = $1',
        [operador],
      );
    } catch (error) {
      codigo = (error as DatabaseError).code;
    } finally {
      await cliente.end();
    }

    expect(codigo).toBe(PRIVILEGIO_INSUFICIENTE);
    expect((await estadoDe(operador)).verificado).toBeNull();
  });
});
