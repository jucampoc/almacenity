import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import pg, { type DatabaseError } from 'pg';
import { ejecutarCli, SALIDA_CORRECTA } from '../prisma/aprovisionamiento-operadores';
import { terminalFalsa } from '../prisma/terminal-falsa';
import { poolPropietario } from './propietario';

const MENSAJE_SIN_ROLES =
  'Las pruebas e2e necesitan DATABASE_URL, DATABASE_URL_MIGRACIONES, DATABASE_URL_PLATAFORMA y DATABASE_URL_OPERADORES_ADMIN de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
const HASH_CONTRASENA = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWRlLXBydWViYQ$aGFzaC1kZS1wcnVlYmE';
const PRIVILEGIO_INSUFICIENTE = '42501';
const FUNCIONES = [
  'crear_sesion_operador(integer, text)',
  'validar_sesion_operador(text)',
  'cerrar_sesion_operador(text)',
  'revocar_sesiones_operador(text)',
];

interface Validada {
  operador_id: number;
  version_credencial: number;
  mfa_completado: boolean;
  vence_en: Date;
}

interface Fila {
  operador: number;
  version: number;
  actividad: Date;
  creada: Date;
  vence: Date;
  cerrada: Date | null;
  motivo: string | null;
  actualizado: Date;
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

function nuevoHash(): string {
  return createHash('sha256').update(randomBytes(32)).digest('hex');
}

function correoUnico(prefijo: string): string {
  return `${prefijo}.${randomBytes(6).toString('hex')}@prueba.co`;
}

async function crearOperador(
  prefijo: string,
  opciones: { activo?: boolean; verificado?: boolean } = {},
): Promise<{ id: number; correo: string }> {
  const correo = correoUnico(prefijo);
  const { rows } = await poolPropietario().query<{ id: number }>(
    `INSERT INTO operadores_plataforma
       (nombre, correo, contrasena_hash, activo, correo_verificado_en, actualizado_en)
     VALUES ('Operador de sesiones', $1, $2, $3, CASE WHEN $4 THEN now() END, now()) RETURNING id`,
    [correo, HASH_CONTRASENA, opciones.activo ?? true, opciones.verificado ?? true],
  );
  return { id: rows[0].id, correo };
}

async function sesionAntigua(
  operador: number,
  hash: string,
  creadaHace: string,
  actividadHace: string,
): Promise<void> {
  await poolPropietario().query(
    `INSERT INTO sesiones_operador
       (operador_id, identificador_hash, version_credencial, creada_en, ultima_actividad_en, vence_en)
     SELECT $1, $2, o.version_credencial, now() - $3::interval, now() - $4::interval,
            now() - $3::interval + interval '12 hours'
     FROM operadores_plataforma o WHERE o.id = $1`,
    [operador, hash, creadaHace, actividadHace],
  );
}

async function filaDe(hash: string): Promise<Fila> {
  const { rows } = await poolPropietario().query<Fila>(
    `SELECT operador_id AS "operador", version_credencial AS "version",
            ultima_actividad_en AS "actividad", creada_en AS "creada", vence_en AS "vence",
            cerrada_en AS "cerrada", motivo_cierre::text AS "motivo", actualizado_en AS "actualizado"
     FROM sesiones_operador WHERE identificador_hash = $1`,
    [hash],
  );
  return rows[0];
}

describe('Funciones de sesión de operadores (e2e)', function () {
  let plataforma: pg.Pool;

  beforeAll(function () {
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
    plataforma = new pg.Pool({ connectionString: urlDe('DATABASE_URL_PLATAFORMA'), max: 6 });
  });

  afterAll(async function () {
    await plataforma.end();
  });

  async function crear(operador: number | null, hash: string | null): Promise<number | null> {
    const { rows } = await plataforma.query<{ id: number | null }>(
      'SELECT public.crear_sesion_operador($1, $2) AS "id"',
      [operador, hash],
    );
    return rows[0].id;
  }

  async function validar(hash: string | null): Promise<Validada[]> {
    const { rows } = await plataforma.query<Validada>(
      'SELECT * FROM public.validar_sesion_operador($1)',
      [hash],
    );
    return rows;
  }

  async function cerrar(hash: string | null): Promise<boolean> {
    const { rows } = await plataforma.query<{ cerrada: boolean }>(
      'SELECT public.cerrar_sesion_operador($1) AS "cerrada"',
      [hash],
    );
    return rows[0].cerrada;
  }

  async function revocar(hash: string | null): Promise<number> {
    const { rows } = await plataforma.query<{ total: number }>(
      'SELECT public.revocar_sesiones_operador($1) AS "total"',
      [hash],
    );
    return rows[0].total;
  }

  async function ejecutarScript(argumentos: string[], fragmentos: string[][] = []) {
    const terminal = terminalFalsa(fragmentos);
    return ejecutarCli({
      argumentos,
      variables: { DATABASE_URL_OPERADORES_ADMIN: urlDe('DATABASE_URL_OPERADORES_ADMIN') },
      entrada: terminal.entrada,
      salida: terminal.salida,
      errores: {
        write: function () {
          return undefined;
        },
      },
      conectar: async function (url) {
        const cliente = new pg.Client({ connectionString: url });
        await cliente.connect();
        return cliente;
      },
      crearCanal: function () {
        throw new Error('El canal no debe usarse en estas pruebas');
      },
    });
  }

  it('crea una sesión abierta con la versión del operador y vencimiento absoluto de 12 horas', async function () {
    const operador = await crearOperador('crear');
    const hash = nuevoHash();

    const id = await crear(operador.id, hash);
    const fila = await filaDe(hash);

    expect(Number.isInteger(id)).toBe(true);
    expect(fila).toMatchObject({ operador: operador.id, version: 1, cerrada: null, motivo: null });
    expect(fila.vence.getTime() - fila.creada.getTime()).toBe(12 * 60 * 60 * 1000);
    expect(fila.actividad.getTime()).toBe(fila.creada.getTime());
    expect(await validar(hash)).toEqual([
      {
        operador_id: operador.id,
        version_credencial: 1,
        mfa_completado: false,
        vence_en: fila.vence,
      },
    ]);
  });

  it('no crea sesiones para operadores inactivos, sin verificar, inexistentes ni con hashes inválidos o repetidos', async function () {
    const inactivo = await crearOperador('crear.inactivo', { activo: false });
    const sinVerificar = await crearOperador('crear.sin.verificar', { verificado: false });
    const activo = await crearOperador('crear.repetido');
    const repetido = nuevoHash();
    await crear(activo.id, repetido);

    const resultados = [
      await crear(inactivo.id, nuevoHash()),
      await crear(sinVerificar.id, nuevoHash()),
      await crear(-1, nuevoHash()),
      await crear(null, nuevoHash()),
      await crear(activo.id, null),
      await crear(activo.id, 'A'.repeat(64)),
      await crear(activo.id, 'a'.repeat(63)),
      await crear(activo.id, repetido),
    ];
    const { rows } = await poolPropietario().query<{ total: number }>(
      'SELECT count(*)::int AS "total" FROM sesiones_operador WHERE operador_id = ANY ($1::int[])',
      [[inactivo.id, sinVerificar.id, activo.id]],
    );

    expect(resultados).toEqual([null, null, null, null, null, null, null, null]);
    expect(rows[0].total).toBe(1);
  });

  it('vence a las 12 horas aunque haya actividad reciente, y vale hasta entonces', async function () {
    const operador = await crearOperador('absoluto');
    const vigente = nuevoHash();
    const vencida = nuevoHash();
    await sesionAntigua(operador.id, vigente, '11 hours 59 minutes', '1 minute');
    await sesionAntigua(operador.id, vencida, '12 hours', '1 minute');
    const antes = await filaDe(vencida);

    const resultadoVigente = await validar(vigente);
    const resultadoVencida = await validar(vencida);

    expect(resultadoVigente).toHaveLength(1);
    expect(resultadoVencida).toEqual([]);
    expect(await filaDe(vencida)).toEqual(antes);
  });

  it('vence tras 30 minutos sin actividad y cada validación correcta renueva la actividad', async function () {
    const operador = await crearOperador('inactividad');
    const activa = nuevoHash();
    const inactiva = nuevoHash();
    await sesionAntigua(operador.id, activa, '2 hours', '29 minutes');
    await sesionAntigua(operador.id, inactiva, '2 hours', '30 minutes');
    const antesActiva = await filaDe(activa);
    const antesInactiva = await filaDe(inactiva);

    const primera = await validar(activa);
    const trasPrimera = await filaDe(activa);
    const rechazada = await validar(inactiva);

    expect(primera).toHaveLength(1);
    expect(trasPrimera.actividad.getTime()).toBeGreaterThan(antesActiva.actividad.getTime());
    expect(trasPrimera.actividad.getTime()).toBeLessThanOrEqual(trasPrimera.vence.getTime());
    expect(trasPrimera.actualizado.getTime()).toBeGreaterThan(antesActiva.actualizado.getTime());
    expect(rechazada).toEqual([]);
    expect(await filaDe(inactiva)).toEqual(antesInactiva);
  });

  it('cerrar invalida solo esa sesión; cerrar de nuevo no cambia nada', async function () {
    const operador = await crearOperador('cerrar');
    const primera = nuevoHash();
    const segunda = nuevoHash();
    await crear(operador.id, primera);
    await crear(operador.id, segunda);

    const cerrada = await cerrar(primera);
    const trasCerrar = await filaDe(primera);
    const repetida = await cerrar(primera);

    expect(cerrada).toBe(true);
    expect(trasCerrar.motivo).toBe('cierre');
    expect(trasCerrar.cerrada).toBeInstanceOf(Date);
    expect(repetida).toBe(false);
    expect(await filaDe(primera)).toEqual(trasCerrar);
    expect(await validar(primera)).toEqual([]);
    expect(await validar(segunda)).toHaveLength(1);
    expect(await cerrar(nuevoHash())).toBe(false);
    expect(await cerrar('no es un hash')).toBe(false);
  });

  it('revocar cierra todas las sesiones abiertas del operador, sin tocar las de otro', async function () {
    const operador = await crearOperador('revocar');
    const otro = await crearOperador('revocar.otro');
    const hashes = [nuevoHash(), nuevoHash(), nuevoHash()];
    for (const hash of hashes) {
      await crear(operador.id, hash);
    }
    const yaCerrada = nuevoHash();
    await crear(operador.id, yaCerrada);
    await cerrar(yaCerrada);
    const deOtro = nuevoHash();
    await crear(otro.id, deOtro);

    const revocadas = await revocar(hashes[0]);
    const filas = await Promise.all(hashes.map(filaDe));

    expect(revocadas).toBe(3);
    for (const fila of filas) {
      expect(fila.motivo).toBe('revocacion');
    }
    expect((await filaDe(yaCerrada)).motivo).toBe('cierre');
    for (const hash of hashes) {
      expect(await validar(hash)).toEqual([]);
    }
    expect(await validar(deOtro)).toHaveLength(1);
    expect(await revocar(hashes[1])).toBe(0);
  });

  it('revocar exige una sesión vigente: una vencida o de otra versión no revoca nada', async function () {
    const operador = await crearOperador('revocar.vencida');
    const vencida = nuevoHash();
    const abierta = nuevoHash();
    await sesionAntigua(operador.id, vencida, '1 hour', '31 minutes');
    await crear(operador.id, abierta);

    expect(await revocar(vencida)).toBe(0);
    expect(await revocar(nuevoHash())).toBe(0);
    expect(await revocar(null)).toBe(0);
    expect(await validar(abierta)).toHaveLength(1);
  });

  it('dos sesiones del mismo operador son independientes', async function () {
    const operador = await crearOperador('dispositivos');
    const vence = nuevoHash();
    const sigue = nuevoHash();
    await sesionAntigua(operador.id, vence, '1 hour', '45 minutes');
    await crear(operador.id, sigue);

    expect(await validar(vence)).toEqual([]);
    expect(await validar(sigue)).toHaveLength(1);
  });

  it('restablecer la contraseña o desactivar con el script invalida todas las sesiones sin modificar las filas', async function () {
    const restablecido = await crearOperador('script.restablecer');
    const desactivado = await crearOperador('script.desactivar');
    const deRestablecido = [nuevoHash(), nuevoHash()];
    const deDesactivado = nuevoHash();
    for (const hash of deRestablecido) {
      await crear(restablecido.id, hash);
    }
    await crear(desactivado.id, deDesactivado);
    const antes = await Promise.all([...deRestablecido, deDesactivado].map(filaDe));
    const frase = 'lámpara verde sobre la mesa del patio';

    const codigos = [
      await ejecutarScript(
        ['restablecer', '--correo', restablecido.correo],
        [[`${frase}\r`], [`${frase}\r`]],
      ),
      await ejecutarScript(['desactivar', '--correo', desactivado.correo]),
    ];
    const validaciones = [];
    for (const hash of [...deRestablecido, deDesactivado]) {
      validaciones.push(await validar(hash));
    }

    expect(codigos).toEqual([SALIDA_CORRECTA, SALIDA_CORRECTA]);
    expect(validaciones).toEqual([[], [], []]);
    expect(await Promise.all([...deRestablecido, deDesactivado].map(filaDe))).toEqual(antes);
    const nueva = nuevoHash();
    await crear(restablecido.id, nueva);
    expect(await validar(nueva)).toEqual([
      expect.objectContaining({ operador_id: restablecido.id, version_credencial: 2 }),
    ]);
  });

  it('validación y cierre concurrentes se serializan y, confirmado el cierre, las validaciones fallan', async function () {
    const operador = await crearOperador('concurrencia');
    const hash = nuevoHash();
    await crear(operador.id, hash);
    const bloqueo = await poolPropietario().connect();
    let resultados: [Validada[], boolean, Validada[]];
    try {
      await bloqueo.query('BEGIN');
      await bloqueo.query(
        'SELECT 1 FROM sesiones_operador WHERE identificador_hash = $1 FOR UPDATE',
        [hash],
      );
      const validacion = validar(hash);
      const cierre = cerrar(hash);
      let esperando = 0;
      for (let intento = 0; intento < 200 && esperando < 2; intento += 1) {
        await new Promise(function (resolver) {
          setTimeout(resolver, 25);
        });
        const { rows } = await poolPropietario().query<{ total: number }>(
          'SELECT count(DISTINCT pid)::int AS "total" FROM pg_locks WHERE NOT granted',
        );
        esperando = rows[0].total;
      }
      expect(esperando).toBe(2);
      await bloqueo.query('COMMIT');
      const [validada, cerrada] = await Promise.all([validacion, cierre]);
      resultados = [validada, cerrada, await validar(hash)];
    } finally {
      await bloqueo.query('ROLLBACK').catch(function () {
        return undefined;
      });
      bloqueo.release();
    }

    expect(resultados[1]).toBe(true);
    expect(resultados[0].length).toBeLessThanOrEqual(1);
    expect(resultados[2]).toEqual([]);
    expect((await filaDe(hash)).motivo).toBe('cierre');
  }, 20000);

  it('todos los fallos de validación dan el mismo resultado vacío', async function () {
    const operador = await crearOperador('genericos');
    const cerrada = nuevoHash();
    await crear(operador.id, cerrada);
    await cerrar(cerrada);

    const resultados = [];
    for (const hash of [cerrada, nuevoHash(), null, '', 'A'.repeat(64), `${nuevoHash()}\n`]) {
      resultados.push(await validar(hash));
    }

    expect(resultados).toEqual([[], [], [], [], [], []]);
  });

  it('las funciones son SECURITY DEFINER del rol de migraciones, con search_path fijo y sin SQL dinámico', async function () {
    const { rows } = await poolPropietario().query<{
      firma: string;
      propietario: string;
      definidor: boolean;
      configuracion: string[];
      lenguaje: string;
      fuente: string;
    }>(
      `SELECT p.oid::regprocedure::text AS "firma", pg_get_userbyid(p.proowner)::text AS "propietario",
              p.prosecdef AS "definidor", p.proconfig AS "configuracion", l.lanname::text AS "lenguaje",
              p.prosrc AS "fuente"
       FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
       WHERE p.oid = ANY ($1::regprocedure[])
       ORDER BY 1`,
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
        lenguaje: 'plpgsql',
      });
      expect(funcion.fuente).not.toMatch(/\bEXECUTE\b/i);
      expect(funcion.fuente).not.toMatch(/\bformat\s*\(/i);
      const referencias =
        funcion.fuente.match(/(?:public\.)?"(?:operadores_plataforma|sesiones_operador)"/g) ?? [];
      expect(referencias.length).toBeGreaterThan(0);
      for (const referencia of referencias) {
        expect(referencia.startsWith('public.')).toBe(true);
      }
    }
  });

  it('solo el dueño y el rol de plataforma pueden ejecutarlas; la API y el aprovisionamiento reciben 42501', async function () {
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
    const codigos: Record<string, (string | undefined)[]> = {};
    for (const variable of ['DATABASE_URL', 'DATABASE_URL_OPERADORES_ADMIN']) {
      const cliente = new pg.Client({ connectionString: urlDe(variable) });
      await cliente.connect();
      codigos[variable] = [];
      try {
        for (const sentencia of [
          "SELECT public.crear_sesion_operador(1, repeat('a', 64))",
          "SELECT * FROM public.validar_sesion_operador(repeat('a', 64))",
          "SELECT public.cerrar_sesion_operador(repeat('a', 64))",
          "SELECT public.revocar_sesiones_operador(repeat('a', 64))",
        ]) {
          try {
            await cliente.query(sentencia);
            codigos[variable].push(undefined);
          } catch (error) {
            codigos[variable].push((error as DatabaseError).code);
          }
        }
      } finally {
        await cliente.end();
      }
    }

    const roles = [
      usuarioDe('DATABASE_URL_MIGRACIONES'),
      usuarioDe('DATABASE_URL_PLATAFORMA'),
    ].sort();
    expect(
      acl.rows.filter(function (fila) {
        return fila.rol === 'PUBLIC';
      }),
    ).toEqual([]);
    for (const firma of FUNCIONES) {
      expect(
        acl.rows
          .filter(function (fila) {
            return fila.firma === firma.replace(/\s/g, '');
          })
          .map(function (fila) {
            return fila.rol;
          })
          .sort(),
      ).toEqual(roles);
    }
    expect(codigos).toEqual({
      DATABASE_URL: Array(4).fill(PRIVILEGIO_INSUFICIENTE),
      DATABASE_URL_OPERADORES_ADMIN: Array(4).fill(PRIVILEGIO_INSUFICIENTE),
    });
  });

  it.each([
    ['leer sesiones', 'SELECT * FROM sesiones_operador LIMIT 1'],
    [
      'crear sesiones',
      "INSERT INTO sesiones_operador (operador_id, identificador_hash, version_credencial, vence_en) VALUES (1, repeat('d', 64), 1, now() + interval '1 hour')",
    ],
    ['renovar sesiones', 'UPDATE sesiones_operador SET ultima_actividad_en = now()'],
    ['borrar sesiones', 'DELETE FROM sesiones_operador'],
  ])('el rol de plataforma no puede %s directamente', async function (_caso, sentencia) {
    const cliente = await plataforma.connect();
    let codigo: string | undefined;
    try {
      await cliente.query('BEGIN');
      await cliente.query(sentencia);
    } catch (error) {
      codigo = (error as DatabaseError).code;
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }

    expect(codigo).toBe(PRIVILEGIO_INSUFICIENTE);
  });
});
