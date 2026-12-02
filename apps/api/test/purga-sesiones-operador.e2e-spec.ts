import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import pg, { type DatabaseError } from 'pg';
import { poolPropietario } from './propietario';

const HASH_CONTRASENA = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWRlLXBydWViYQ$aGFzaC1kZS1wcnVlYmE';
const PRIVILEGIO_INSUFICIENTE = '42501';

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

function nuevoHash(): string {
  return createHash('sha256').update(randomBytes(32)).digest('hex');
}

async function crearOperador(): Promise<number> {
  const { rows } = await poolPropietario().query<{ id: number }>(
    `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, actualizado_en)
     VALUES ('Operador de purga', $1, $2, now(), now()) RETURNING id`,
    [`purga.${randomBytes(6).toString('hex')}@prueba.co`, HASH_CONTRASENA],
  );
  return rows[0].id;
}

async function insertar(
  operador: number,
  creadaHace: string,
  actividadHace: string,
  cerradaHace: string | null,
  version = 1,
): Promise<string> {
  const hash = nuevoHash();
  await poolPropietario().query(
    `INSERT INTO sesiones_operador
       (operador_id, identificador_hash, version_credencial, creada_en, ultima_actividad_en, vence_en,
        cerrada_en, motivo_cierre)
     VALUES ($1, $2, $6, now() - $3::interval, now() - $4::interval, now() - $3::interval + interval '12 hours',
             now() - $5::interval, CASE WHEN $5::interval IS NULL THEN NULL ELSE 'cierre' END::motivo_cierre_sesion_operador)`,
    [operador, hash, creadaHace, actividadHace, cerradaHace, version],
  );
  return hash;
}

async function existentes(hashes: string[]): Promise<string[]> {
  const { rows } = await poolPropietario().query<{ hash: string }>(
    'SELECT identificador_hash AS "hash" FROM sesiones_operador WHERE identificador_hash = ANY ($1::text[])',
    [hashes],
  );
  return rows
    .map(function (fila) {
      return fila.hash;
    })
    .sort();
}

describe('Purga de sesiones de operadores (e2e)', function () {
  let plataforma: pg.Pool;

  beforeAll(function () {
    plataforma = new pg.Pool({ connectionString: urlDe('DATABASE_URL_PLATAFORMA'), max: 2 });
  });

  afterAll(async function () {
    await plataforma.end();
  });

  async function purgar(limite: number | null): Promise<number> {
    const { rows } = await plataforma.query<{ borradas: number }>(
      'SELECT public.purgar_sesiones_operador($1) AS "borradas"',
      [limite],
    );
    return rows[0].borradas;
  }

  it('borra las cerradas o vencidas hace más de 30 días y conserva las vigentes y las recientes', async function () {
    const operador = await crearOperador();
    const cerradaAntigua = await insertar(operador, '40 days', '40 days', '31 days');
    const cerradaReciente = await insertar(operador, '40 days', '40 days', '29 days');
    const vencidaAntigua = await insertar(operador, '31 days', '30 days 12 hours 5 minutes', null);
    const vencidaReciente = await insertar(operador, '29 days', '29 days', null);
    const inactivaAntigua = await insertar(operador, '30 days 10 hours', '30 days 9 hours', null);
    const vigente = await insertar(operador, '1 hour', '1 minute', null);

    await purgar(10000);

    expect(
      await existentes([
        cerradaAntigua,
        cerradaReciente,
        vencidaAntigua,
        vencidaReciente,
        inactivaAntigua,
        vigente,
      ]),
    ).toEqual([cerradaReciente, vencidaReciente, vigente].sort());
  });

  it('una sesión rechazada por versión distinta sigue abierta y solo se purga cuando además vence', async function () {
    const operador = await crearOperador();
    await poolPropietario().query(
      'UPDATE operadores_plataforma SET version_credencial = 2 WHERE id = $1',
      [operador],
    );
    const rechazadaVigente = await insertar(operador, '1 hour', '1 minute', null, 1);
    const rechazadaVencidaHaceMucho = await insertar(
      operador,
      '31 days',
      '30 days 12 hours 5 minutes',
      null,
      1,
    );

    await purgar(10000);

    expect(await existentes([rechazadaVigente, rechazadaVencidaHaceMucho])).toEqual([
      rechazadaVigente,
    ]);
  });

  it('respeta el límite del lote y repetir la purga no borra nada más', async function () {
    const operador = await crearOperador();
    const antiguas = [];
    for (let indice = 0; indice < 3; indice += 1) {
      antiguas.push(await insertar(operador, '40 days', '40 days', '35 days'));
    }

    const primera = await purgar(2);
    const segunda = await purgar(10000);
    const tercera = await purgar(10000);

    expect(primera).toBe(2);
    expect(segunda).toBeGreaterThanOrEqual(1);
    expect(tercera).toBe(0);
    expect(await existentes(antiguas)).toEqual([]);
    expect([await purgar(0), await purgar(-1), await purgar(null)]).toEqual([0, 0, 0]);
  });

  it('es SECURITY DEFINER del rol de migraciones con search_path fijo; solo la ejecuta el rol de plataforma', async function () {
    const { rows } = await poolPropietario().query<{
      propietario: string;
      definidor: boolean;
      configuracion: string[];
      fuente: string;
      roles: string[];
    }>(
      `SELECT pg_get_userbyid(p.proowner)::text AS "propietario", p.prosecdef AS "definidor",
              p.proconfig AS "configuracion", p.prosrc AS "fuente",
              ARRAY(SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
                    FROM aclexplode(p.proacl) a ORDER BY 1) AS "roles"
       FROM pg_proc p WHERE p.oid = 'public.purgar_sesiones_operador(integer)'::regprocedure`,
    );
    const migraciones = decodeURIComponent(new URL(urlDe('DATABASE_URL_MIGRACIONES')).username);
    const plataformaRol = decodeURIComponent(new URL(urlDe('DATABASE_URL_PLATAFORMA')).username);

    expect(rows[0]).toMatchObject({
      propietario: migraciones,
      definidor: true,
      configuracion: ['search_path=pg_catalog, pg_temp'],
      roles: [migraciones, plataformaRol].sort(),
    });
    expect(rows[0].fuente).not.toMatch(/\bEXECUTE\b/i);
    for (const referencia of rows[0].fuente.match(/(?:public\.)?"sesiones_operador"/g) ?? []) {
      expect(referencia.startsWith('public.')).toBe(true);
    }
  });

  it.each([
    ['DATABASE_URL', 'SELECT public.purgar_sesiones_operador(1)'],
    ['DATABASE_URL_OPERADORES_ADMIN', 'SELECT public.purgar_sesiones_operador(1)'],
    ['DATABASE_URL', 'DELETE FROM sesiones_operador'],
    ['DATABASE_URL_PLATAFORMA', 'DELETE FROM sesiones_operador'],
    ['DATABASE_URL_OPERADORES_ADMIN', 'DELETE FROM sesiones_operador'],
  ])('con %s, "%s" falla por privilegio', async function (variable, sentencia) {
    const cliente = new pg.Client({ connectionString: urlDe(variable) });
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
});
