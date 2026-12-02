import 'dotenv/config';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E } from './dominio-e2e';
import { poolPropietario } from './propietario';

const FRASE = 'frase de acceso de estado de empresas e2e';
const PRIVILEGIO_INSUFICIENTE = '42501';
const CHEQUEO = '23514';
const FIRMA = 'cambiar_estado_empresa(text,integer,text,text,integer,text)';

interface Evento {
  operador: number;
  accion: string;
  motivo: string;
  anterior: string;
  nuevo: string;
  version: number;
  clave: string;
}

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

function cookieDe(respuesta: request.Response): string {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  }) as string;
  return linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0];
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

async function conRol<T>(variable: string, operacion: (cliente: pg.Client) => Promise<T>) {
  const cliente = new pg.Client({ connectionString: urlDe(variable) });
  await cliente.connect();
  try {
    return await operacion(cliente);
  } finally {
    await cliente.end();
  }
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code ?? (error as Error).message;
  }
}

describe('Estado operativo, suspensión y reactivación de empresas (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  let sesion: string;
  let operadorId: number;
  const creadas: number[] = [];

  async function operador(permisos: string[]): Promise<{ id: number; sesion: string }> {
    const correo = `estado.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador estado', $1, $2, now(), $3::text[], now()) RETURNING id`,
      [correo, hashFrase, permisos],
    );
    const inicio = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    const previa = cookieDe(inicio);
    const totp = await request(app.getHttpServer())
      .post('/api/plataforma/mfa/totp')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${previa}`)
      .expect(200);
    const confirmacion = await request(app.getHttpServer())
      .post('/api/plataforma/mfa/totp/confirmar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${previa}`)
      .send({
        codigo: codigoTotp((totp.body as { secreto: string }).secreto, pasoDeTiempo(Date.now())),
      })
      .expect(200);
    return { id: rows[0].id, sesion: cookieDe(confirmacion) };
  }

  function accion(
    tipo: 'suspender' | 'reactivar',
    empresaId: number,
    cuerpo: Record<string, unknown>,
    cookie = sesion,
  ) {
    return request(app.getHttpServer())
      .post(`/api/plataforma/empresas/${empresaId}/${tipo}`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${cookie}`)
      .send(cuerpo);
  }

  function cuerpo(versionEsperada: number, motivo = 'Prueba de suspensión') {
    return { motivo, versionEsperada, claveIdempotencia: randomUUID() };
  }

  async function nuevaEmpresa(): Promise<number> {
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, actualizado_en)
       VALUES ('Empresa de estado', $1, now()) RETURNING id`,
      [`estado-${randomBytes(4).toString('hex')}`],
    );
    creadas.push(rows[0].id);
    return rows[0].id;
  }

  async function estadoDe(id: number) {
    const { rows } = await poolPropietario().query<{
      estado: string;
      version: number;
      activa: boolean;
    }>(
      'SELECT estado_operativo AS estado, version_estado AS version, activa FROM empresas WHERE id = $1',
      [id],
    );
    return rows[0];
  }

  async function eventosDe(id: number): Promise<Evento[]> {
    const { rows } = await poolPropietario().query<Evento>(
      `SELECT operador_id AS operador, accion, motivo, estado_anterior AS anterior, estado_nuevo AS nuevo,
              version, clave_idempotencia AS clave
       FROM eventos_estado_empresa WHERE empresa_id = $1 ORDER BY version`,
      [id],
    );
    return rows;
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    const creado = await operador(['plataforma.empresas.suspender', 'plataforma.empresas.ver']);
    sesion = creado.sesion;
    operadorId = creado.id;
  });

  afterAll(async function () {
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  it('las empresas nacen activas con versión 0 y el listado muestra el estado', async function () {
    const id = await nuevaEmpresa();
    expect(await estadoDe(id)).toEqual({ estado: 'activa', version: 0, activa: true });
    const lista = await request(app.getHttpServer())
      .get('/api/plataforma/empresas')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .expect(200);
    expect(
      (lista.body as Record<string, unknown>[]).find(function (empresa) {
        return empresa.id === id;
      }),
    ).toEqual(expect.objectContaining({ estadoOperativo: 'activa', versionEstado: 0 }));
  });

  it('suspende y reactiva con versión, deja eventos con quién, cuándo y por qué, y no cambia la publicación', async function () {
    const id = await nuevaEmpresa();
    const suspension = cuerpo(0, '  Falta de pago de prueba  ');
    const suspendida = await accion('suspender', id, suspension).expect(200);
    expect(suspendida.body).toEqual({
      id,
      estadoOperativo: 'suspendida',
      versionEstado: 1,
      repetido: false,
    });
    expect(await estadoDe(id)).toEqual({ estado: 'suspendida', version: 1, activa: true });
    const reactivacion = cuerpo(1, 'Pago recibido');
    const reactivada = await accion('reactivar', id, reactivacion).expect(200);
    expect(reactivada.body).toEqual({
      id,
      estadoOperativo: 'activa',
      versionEstado: 2,
      repetido: false,
    });
    expect(await eventosDe(id)).toEqual([
      {
        operador: operadorId,
        accion: 'suspendida',
        motivo: 'Falta de pago de prueba',
        anterior: 'activa',
        nuevo: 'suspendida',
        version: 1,
        clave: suspension.claveIdempotencia,
      },
      {
        operador: operadorId,
        accion: 'reactivada',
        motivo: 'Pago recibido',
        anterior: 'suspendida',
        nuevo: 'activa',
        version: 2,
        clave: reactivacion.claveIdempotencia,
      },
    ]);
  });

  it('rechaza transiciones inválidas y versiones viejas con el estado actual', async function () {
    const id = await nuevaEmpresa();
    await accion('reactivar', id, cuerpo(0)).expect(409);
    await accion('suspender', id, cuerpo(0)).expect(200);
    const yaSuspendida = await accion('suspender', id, cuerpo(1)).expect(409);
    expect((yaSuspendida.body as { message: string }).message).toBe(
      'La empresa ya está suspendida.',
    );
    const vieja = await accion('reactivar', id, cuerpo(0)).expect(409);
    expect(vieja.body).toEqual(
      expect.objectContaining({ estadoOperativo: 'suspendida', versionEstado: 1 }),
    );
    expect(await eventosDe(id)).toHaveLength(1);
  });

  it('un reintento con la misma clave y el mismo cuerpo devuelve el resultado sin otro evento; con otro cuerpo responde 409', async function () {
    const id = await nuevaEmpresa();
    const solicitud = cuerpo(0);
    await accion('suspender', id, solicitud).expect(200);
    const repetida = await accion('suspender', id, solicitud).expect(200);
    expect(repetida.body).toEqual({
      id,
      estadoOperativo: 'suspendida',
      versionEstado: 1,
      repetido: true,
    });
    await accion('suspender', id, { ...solicitud, motivo: 'Otro motivo' }).expect(409);
    await accion('reactivar', id, solicitud).expect(409);
    const otra = await nuevaEmpresa();
    await accion('suspender', otra, solicitud).expect(409);
    expect(await eventosDe(id)).toHaveLength(1);
    expect(await eventosDe(otra)).toEqual([]);
  });

  it('suspensiones simultáneas con la misma versión: solo una cambia el estado', async function () {
    const id = await nuevaEmpresa();
    const respuestas = await Promise.all([
      accion('suspender', id, cuerpo(0)),
      accion('suspender', id, cuerpo(0)),
      accion('suspender', id, cuerpo(0)),
    ]);
    expect(
      respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort(),
    ).toEqual([200, 409, 409]);
    expect(await estadoDe(id)).toEqual({ estado: 'suspendida', version: 1, activa: true });
    expect(await eventosDe(id)).toHaveLength(1);
  });

  it('la empresa interna no se suspende: lo rechaza el servicio, la función y la base', async function () {
    const respuesta = await accion('suspender', 1, cuerpo(0)).expect(409);
    expect((respuesta.body as { message: string }).message).toBe(
      'La empresa interna no se puede suspender.',
    );
    await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
      const { rows } = await cliente.query<{ resultado: string }>(
        `SELECT resultado FROM cambiar_estado_empresa($1, 1, 'suspendida', 'Prueba', 0, $2)`,
        [sha256(sesion), randomUUID()],
      );
      expect(rows).toEqual([{ resultado: 'interna' }]);
    });
    expect(
      await codigoDeError(
        poolPropietario().query(
          "UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 1 WHERE id = 1",
        ),
      ),
    ).toBe(CHEQUEO);
    expect(await estadoDe(1)).toEqual(expect.objectContaining({ estado: 'activa' }));
    expect(await eventosDe(1)).toEqual([]);
  });

  it('valida permiso, empresa y datos', async function () {
    const id = await nuevaEmpresa();
    const sinPermiso = await operador(['plataforma.empresas.ver']);
    await accion('suspender', id, cuerpo(0), sinPermiso.sesion).expect(403);
    await accion('suspender', 2_000_000_000, cuerpo(0)).expect(404);
    await accion('reactivar', 2_000_000_000, cuerpo(0)).expect(404);
    for (const malo of [
      { ...cuerpo(0), motivo: '   ' },
      { ...cuerpo(0), motivo: 'x'.repeat(501) },
      { ...cuerpo(0), versionEsperada: -1 },
      { ...cuerpo(0), versionEsperada: 1.5 },
      { ...cuerpo(0), claveIdempotencia: 'no-es-uuid' },
      { motivo: 'Sin versión', claveIdempotencia: randomUUID() },
      { ...cuerpo(0), estadoOperativo: 'suspendida' },
    ]) {
      await accion('suspender', id, malo).expect(400);
    }
    expect(await eventosDe(id)).toEqual([]);
  });

  it('la función rechaza sesiones inexistentes y datos inválidos sin cambiar nada', async function () {
    const id = await nuevaEmpresa();
    await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
      const { rows: sinSesion } = await cliente.query(
        `SELECT * FROM cambiar_estado_empresa($1, $2, 'suspendida', 'Prueba', 0, $3)`,
        [sha256('inexistente'), id, randomUUID()],
      );
      expect(sinSesion).toEqual([]);
      for (const [nuevo, motivo, version, clave] of [
        ['cancelada', 'Prueba', 0, randomUUID()],
        ['suspendida', '   ', 0, randomUUID()],
        ['suspendida', 'Prueba', -1, randomUUID()],
        ['suspendida', 'Prueba', 0, 'corta'],
      ] as const) {
        const { rows } = await cliente.query<{ resultado: string }>(
          'SELECT resultado FROM cambiar_estado_empresa($1, $2, $3, $4, $5, $6)',
          [sha256(sesion), id, nuevo, motivo, version, clave],
        );
        expect(rows).toEqual([{ resultado: 'invalido' }]);
      }
    });
    expect(await estadoDe(id)).toEqual({ estado: 'activa', version: 0, activa: true });
  });

  it('la base exige versión al cambiar el estado y que las empresas nazcan activas', async function () {
    const id = await nuevaEmpresa();
    for (const sentencia of [
      "UPDATE empresas SET estado_operativo = 'suspendida' WHERE id = $1",
      'UPDATE empresas SET version_estado = version_estado + 1 WHERE id = $1',
      "UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 2 WHERE id = $1",
      "UPDATE empresas SET estado_operativo = 'cancelada', version_estado = version_estado + 1 WHERE id = $1",
    ]) {
      expect(await codigoDeError(poolPropietario().query(sentencia, [id]))).toBe(CHEQUEO);
    }
    expect(
      await codigoDeError(
        poolPropietario().query(
          `INSERT INTO empresas (nombre, identificador, estado_operativo, actualizado_en)
           VALUES ('Nace suspendida', 'nace-suspendida', 'suspendida', now())`,
        ),
      ),
    ).toBe(CHEQUEO);
  });

  it('los eventos no se modifican, no se borran ni se vacían', async function () {
    const id = await nuevaEmpresa();
    await accion('suspender', id, cuerpo(0)).expect(200);
    for (const sentencia of [
      "UPDATE eventos_estado_empresa SET motivo = 'Otro' WHERE empresa_id = $1",
      'DELETE FROM eventos_estado_empresa WHERE empresa_id = $1',
    ]) {
      expect(await codigoDeError(poolPropietario().query(sentencia, [id]))).toBe(CHEQUEO);
    }
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      expect(await codigoDeError(cliente.query('TRUNCATE eventos_estado_empresa'))).toBe(CHEQUEO);
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }
    expect(await eventosDe(id)).toHaveLength(1);
  });

  it('ni la API ni la plataforma escriben el estado directamente ni leen los eventos', async function () {
    for (const variable of ['DATABASE_URL', 'DATABASE_URL_PLATAFORMA']) {
      await conRol(variable, async function (cliente) {
        expect(
          await codigoDeError(
            cliente.query(
              "UPDATE empresas SET estado_operativo = 'suspendida', version_estado = 1 WHERE id = 2000000000",
            ),
          ),
        ).toBe(PRIVILEGIO_INSUFICIENTE);
        expect(await codigoDeError(cliente.query('SELECT 1 FROM eventos_estado_empresa'))).toBe(
          PRIVILEGIO_INSUFICIENTE,
        );
      });
    }
    await conRol('DATABASE_URL', async function (cliente) {
      expect(
        await codigoDeError(
          cliente.query("SELECT * FROM cambiar_estado_empresa('x', 1, 'activa', 'x', 0, 'x')"),
        ),
      ).toBe(PRIVILEGIO_INSUFICIENTE);
      const { rows } = await cliente.query<{ estado: string }>(
        'SELECT estado_operativo AS estado FROM empresas WHERE id = 1',
      );
      expect(rows).toEqual([{ estado: 'activa' }]);
    });
  });

  it('propiedades de la función: propietario, search_path, SECURITY DEFINER y EXECUTE sin PUBLIC', async function () {
    const { rows: propietario } = await poolPropietario().query<{ rol: string }>(
      'SELECT current_user AS rol',
    );
    const { rows } = await poolPropietario().query<{
      propietario: string;
      definer: boolean;
      configuracion: string[];
      publico: boolean;
    }>(
      `SELECT pg_get_userbyid(p.proowner) AS propietario, p.prosecdef AS definer,
              p.proconfig AS configuracion,
              has_function_privilege('public', p.oid, 'EXECUTE') AS publico
       FROM pg_proc p WHERE p.oid = $1::regprocedure`,
      [FIRMA],
    );
    expect(rows).toEqual([
      {
        propietario: propietario[0].rol,
        definer: true,
        configuracion: ['search_path=pg_catalog, pg_temp'],
        publico: false,
      },
    ]);
    const { rows: concedidos } = await poolPropietario().query<{ rol: string }>(
      `SELECT DISTINCT a.grantee::regrole::text AS rol
       FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
       WHERE p.oid = $1::regprocedure AND a.grantee <> p.proowner AND a.privilege_type = 'EXECUTE'`,
      [FIRMA],
    );
    const rolPlataforma = await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
      const { rows: actual } = await cliente.query<{ rol: string }>('SELECT current_user AS rol');
      return actual[0].rol;
    });
    expect(
      concedidos.map(function (fila) {
        return fila.rol.replace(/"/g, '');
      }),
    ).toEqual([rolPlataforma]);
  });
});
