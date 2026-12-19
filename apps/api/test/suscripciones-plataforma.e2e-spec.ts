import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import type { EmpresaPlataforma, PlanPlataforma } from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import {
  MENSAJE_EMPRESA_CON_SUSCRIPCION,
  MENSAJE_EMPRESA_NO_FACTURABLE,
} from './../src/plataforma/suscripciones/suscripciones-plataforma.service';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E } from './dominio-e2e';
import { poolPropietario } from './propietario';
import { confirmarPruebaCorreoE2e } from './prueba-correo-e2e';

const FRASE = 'frase de acceso de suscripciones e2e';
const CHEQUEO = '23514';
const PRIVILEGIO_INSUFICIENTE = '42501';
const MARCA = `Suscripción ${randomBytes(4).toString('hex')}`;
const NOMBRE_MIGRACION = '20270210120000_planes_suscripciones';
const MIGRACION_COBROS = '20270211120000_cobros_y_suspension_impago';
const MIGRACION_CICLOS = '20270212120000_ciclos_saldos_y_avisos_suscripcion';
const MIGRACION_CIERRE = '20270213120000_cierre_cobros_manuales';
const MIGRACION_TERMINACIONES = '20270214120000_cierre_terminaciones_programadas';
const PRISMA = join(__dirname, '..', 'prisma');
const REGISTRAR = 'plataforma.empresas.suscripcion';
const VER = 'plataforma.empresas.ver';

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

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code ?? (error as Error).message;
  }
}

describe('Planes y suscripciones de la plataforma (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  let administrador: { id: number; sesion: string };
  let planes: number[];
  const creadas: number[] = [];

  async function operador(
    permisos: string[],
    conMfa = true,
  ): Promise<{ id: number; sesion: string }> {
    const correo = `suscripcion.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador suscripciones', $1, $2, now(), $3::text[], now()) RETURNING id`,
      [correo, hashFrase, permisos],
    );
    const inicio = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    const previa = cookieDe(inicio);
    if (!conMfa) {
      return { id: rows[0].id, sesion: previa };
    }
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

  function consultar(ruta: string, sesion = administrador.sesion) {
    return request(app.getHttpServer())
      .get(`/api/plataforma/${ruta}`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
  }

  function registrar(empresaId: number, cuerpo: unknown, sesion = administrador.sesion) {
    return request(app.getHttpServer())
      .post(`/api/plataforma/empresas/${empresaId}/suscripcion`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .send(cuerpo as object);
  }

  function contrato(indice = 0) {
    return {
      planId: planes[indice],
      contratadaEl: '2026-01-31',
      precioEsperado: indice === 0 ? 1000.5 : 2000,
    };
  }

  async function nuevaEmpresa(): Promise<number> {
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, actualizado_en)
       VALUES ($1, $2, now()) RETURNING id`,
      [`${MARCA} ${creadas.length}`, `sus-${randomBytes(4).toString('hex')}`],
    );
    creadas.push(rows[0].id);
    return rows[0].id;
  }

  async function empresa(id: number): Promise<EmpresaPlataforma> {
    return (await consultar(`empresas/${id}`).expect(200)).body as EmpresaPlataforma;
  }

  async function filasDe(id: number) {
    const { rows } = await poolPropietario().query<{ plan: number; operador: number }>(
      'SELECT plan_id AS plan, registrada_por AS operador FROM suscripciones WHERE empresa_id = $1',
      [id],
    );
    return rows;
  }

  beforeAll(async function () {
    process.env.CORREO_CUENTAS_CANAL = 'buzon_local';
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    administrador = await operador([VER, REGISTRAR, 'plataforma.empresas.suspender']);
    await confirmarPruebaCorreoE2e(administrador.id);
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO planes (nombre, precio_mensual_cop, limite_usuarios, limite_productos_activos,
                           limite_almacenamiento_bytes, actualizado_en)
       VALUES ($1, 1000.50, 2, 3, 5000000000, now()), ($2, 2000, 4, 6, 8, now()) RETURNING id`,
      [`${MARCA} ficticio A`, `${MARCA} ficticio B`],
    );
    planes = rows.map(function (fila) {
      return fila.id;
    });
  });

  afterAll(async function () {
    await borrarEmpresasDePrueba(creadas);
    await poolPropietario().query('DELETE FROM planes WHERE id = ANY($1::int[])', [planes]);
    await app.close();
  });

  it('la migración no siembra planes ni suscripciones', function () {
    const sql = readFileSync(join(PRISMA, 'migrations', NOMBRE_MIGRACION, 'migration.sql'), 'utf8');
    expect(sql).not.toMatch(/INSERT INTO "planes"/);
    expect(sql.match(/INSERT INTO/g)).toHaveLength(1);
    expect(sql).not.toMatch(/UPDATE "operadores_plataforma"/);
  });

  it('lista los planes con precio y límites como números', async function () {
    const lista = (await consultar('planes').expect(200)).body as PlanPlataforma[];
    expect(
      lista.find(function (plan) {
        return plan.id === planes[0];
      }),
    ).toEqual({
      id: planes[0],
      nombre: `${MARCA} ficticio A`,
      precioMensualCop: 1000.5,
      limiteUsuarios: 2,
      limiteProductosActivos: 3,
      limiteAlmacenamientoBytes: 5000000000,
    });
  });

  it('registra una suscripción una sola vez, con quién, y deja intactas las demás empresas', async function () {
    const [una, otra] = [await nuevaEmpresa(), await nuevaEmpresa()];
    expect(await empresa(una)).toMatchObject({
      situacionSuscripcion: 'sin_suscripcion',
      suscripcion: null,
    });
    const otraAntes = await empresa(otra);
    const creada = await registrar(una, contrato()).expect(200);
    expect(creada.body).toEqual({ id: una, planId: planes[0], registrada: true });
    expect(await empresa(una)).toMatchObject({
      situacionSuscripcion: 'con_suscripcion',
      suscripcion: {
        planId: planes[0],
        plan: `${MARCA} ficticio A`,
        precioPactadoCop: 1000.5,
        contratadaEl: '2026-01-31',
        registradaEn: expect.any(String) as string,
      },
    });
    expect((await registrar(una, contrato()).expect(200)).body).toMatchObject({
      registrada: false,
    });
    const conflicto = await registrar(una, contrato(1)).expect(409);
    expect(conflicto.body).toMatchObject({ message: MENSAJE_EMPRESA_CON_SUSCRIPCION });
    expect(await filasDe(una)).toEqual([{ plan: planes[0], operador: administrador.id }]);
    expect(await empresa(otra)).toEqual(otraAntes);
  });

  it('dos registros simultáneos con planes distintos dejan una sola suscripción', async function () {
    const id = await nuevaEmpresa();
    const respuestas = await Promise.all([registrar(id, contrato()), registrar(id, contrato(1))]);
    expect(
      respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort(),
    ).toEqual([200, 409]);
    expect(await filasDe(id)).toHaveLength(1);
  });

  it('el estado operativo y la suscripción son independientes', async function () {
    const id = await nuevaEmpresa();
    await request(app.getHttpServer())
      .post(`/api/plataforma/empresas/${id}/suspender`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${administrador.sesion}`)
      .send({
        motivo: 'Prueba',
        versionEsperada: 0,
        claveIdempotencia: '3f0d2c1a-6b5e-4f7a-8c9d-0e1f2a3b4c5d',
      })
      .expect(200);
    expect(await empresa(id)).toMatchObject({
      estadoOperativo: 'suspendida',
      situacionSuscripcion: 'sin_suscripcion',
    });
    await registrar(id, contrato()).expect(200);
    expect(await empresa(id)).toMatchObject({
      estadoOperativo: 'suspendida',
      versionEstado: 1,
      situacionSuscripcion: 'con_suscripcion',
    });
  });

  it('filtra por suscripción, combinada con el nombre y el estado operativo', async function () {
    const [con, sin] = [await nuevaEmpresa(), await nuevaEmpresa()];
    await registrar(con, contrato()).expect(200);
    const marca = encodeURIComponent(MARCA);
    async function ids(filtro: string): Promise<number[]> {
      const respuesta = await consultar(`empresas?${filtro}`).expect(200);
      return (respuesta.body as EmpresaPlataforma[]).map(function (fila) {
        return fila.id;
      });
    }
    const conSuscripcion = await ids(`nombre=${marca}&suscripcion=con_suscripcion`);
    expect(conSuscripcion).toContain(con);
    expect(conSuscripcion).not.toContain(sin);
    const sinSuscripcion = await ids(`nombre=${marca}&suscripcion=sin_suscripcion`);
    expect(sinSuscripcion).toContain(sin);
    expect(sinSuscripcion).not.toContain(con);
    expect(await ids('suscripcion=sin_suscripcion')).not.toContain(1);
    expect(await ids('suscripcion=no_facturable')).toEqual([1]);
    const activas = await ids(`nombre=${marca}&suscripcion=con_suscripcion&estado=activa`);
    expect(activas).toContain(con);
    expect(activas).not.toContain(creadas[3]);
    expect(await ids(`nombre=${marca}&suscripcion=vencida`)).toContain(con);
    expect(await ids(`nombre=${marca}&suscripcion=al_dia`)).not.toContain(con);
    await consultar('empresas?suscripcion=cancelada').expect(400);
    await consultar('empresas?suscripcion=').expect(400);
  });

  it('la empresa interna no lleva suscripción, tampoco con el rol propietario (D8)', async function () {
    const respuesta = await registrar(1, contrato()).expect(409);
    expect(respuesta.body).toMatchObject({ message: MENSAJE_EMPRESA_NO_FACTURABLE });
    expect(
      await codigoDeError(
        poolPropietario().query(
          `INSERT INTO suscripciones (empresa_id, plan_id, registrada_por, contratada_el, precio_pactado_cop)
           VALUES (1, $1, $2, '2026-01-01', 1)`,
          [planes[0], administrador.id],
        ),
      ),
    ).toBe(CHEQUEO);
    expect(await empresa(1)).toMatchObject({
      situacionSuscripcion: 'no_facturable',
      suscripcion: null,
    });
  });

  it('rechaza empresas y planes inexistentes y cuerpos inválidos', async function () {
    const id = await nuevaEmpresa();
    await registrar(2147483647, contrato()).expect(404);
    await registrar(99999999999, contrato()).expect(404);
    await registrar(id, { ...contrato(), planId: 2147483647 }).expect(400);
    for (const cuerpo of [
      {},
      { planId: planes[0] },
      { ...contrato(), planId: null },
      { ...contrato(), planId: 0 },
      { ...contrato(), planId: 1.5 },
      { ...contrato(), planId: '1' },
      { ...contrato(), planId: 99999999999 },
      { ...contrato(), contratadaEl: '2026-02-30' },
      { ...contrato(), contratadaEl: '2026-01-31T00:00:00Z' },
      { ...contrato(), contratadaEl: '2999-01-01' },
      { ...contrato(), precioEsperado: 1000.501 },
      { ...contrato(), precioEsperado: '1000.5' },
      { ...contrato(), precio: 1 },
      { ...contrato(), registradaEn: '2026-01-01' },
    ]) {
      await registrar(id, cuerpo).expect(400);
    }
    expect(await filasDe(id)).toEqual([]);
  });

  it('exige el permiso propio, la sesión y el MFA en llamadas directas', async function () {
    const id = await nuevaEmpresa();
    const otros = await operador([
      VER,
      'plataforma.empresas.crear',
      'plataforma.empresas.subdominio',
      'plataforma.empresas.suspender',
    ]);
    await consultar('planes', otros.sesion).expect(200);
    await registrar(id, contrato(), otros.sesion).expect(403);
    const soporte = await operador(['plataforma.reclamos.ver']);
    await consultar('planes', soporte.sesion).expect(403);
    await registrar(id, contrato(), soporte.sesion).expect(403);
    const sinMfa = await operador([VER, REGISTRAR], false);
    const pendiente = await registrar(id, contrato(), sinMfa.sesion).expect(403);
    expect(pendiente.body).toMatchObject({ codigo: 'MFA_PENDIENTE' });
    await registrar(id, contrato(), 'inventada').expect(401);
    expect(await filasDe(id)).toEqual([]);
  });

  it('el permiso no se combina con los del soporte central', async function () {
    for (const permiso of [
      'plataforma.reclamos.ver',
      'plataforma.avisos_vinculo.cerrar',
      'plataforma.cola_correo.reanudar',
    ]) {
      expect(
        await codigoDeError(
          poolPropietario().query(
            `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, permisos, actualizado_en)
             VALUES ('Mezcla', $1, $2, $3::text[], now())`,
            [`mezcla.${randomBytes(6).toString('hex')}@prueba.co`, hashFrase, [REGISTRAR, permiso]],
          ),
        ),
      ).toBe(CHEQUEO);
    }
  });

  it('los datos de una suscripción no cambian ni se borran, y un plan contratado tampoco se borra', async function () {
    const id = await nuevaEmpresa();
    await registrar(id, contrato()).expect(200);
    for (const sentencia of [
      `UPDATE suscripciones SET plan_id = ${planes[1]} WHERE empresa_id = ${id}`,
      `DELETE FROM suscripciones WHERE empresa_id = ${id}`,
      'TRUNCATE suscripciones CASCADE',
    ]) {
      expect(await codigoDeError(poolPropietario().query(sentencia))).toBe(CHEQUEO);
    }
    expect(
      await codigoDeError(poolPropietario().query('DELETE FROM planes WHERE id = $1', [planes[0]])),
    ).toMatch(/^(23001|23503)$/);
  });

  it.each([
    ['0', '1', '1', '1'],
    ['-1', '1', '1', '1'],
    ['1', '0', '1', '1'],
    ['1', '1', '0', '1'],
    ['1', '1', '1', '0'],
  ])('la base rechaza un plan con precio %s y límites %s, %s y %s', async function (...valores) {
    expect(
      await codigoDeError(
        poolPropietario().query(
          `INSERT INTO planes (nombre, precio_mensual_cop, limite_usuarios, limite_productos_activos,
                                 limite_almacenamiento_bytes, actualizado_en)
             VALUES ('Inválido', $1, $2, $3, $4, now())`,
          valores,
        ),
      ),
    ).toBe(CHEQUEO);
  });

  it.each([
    ['DATABASE_URL', 'SELECT 1 FROM planes'],
    ['DATABASE_URL', 'SELECT 1 FROM suscripciones'],
    ['DATABASE_URL', "SELECT registrar_suscripcion_empresa('x', 1, 1, '2026-01-01', 1)"],
    ['DATABASE_URL_PLATAFORMA', 'DELETE FROM suscripciones'],
    [
      'DATABASE_URL_PLATAFORMA',
      'INSERT INTO suscripciones (empresa_id, plan_id, registrada_por) VALUES (1, 1, 1)',
    ],
    ['DATABASE_URL_PLATAFORMA', 'UPDATE planes SET precio_mensual_cop = 1'],
    ['DATABASE_URL_OPERADORES_ADMIN', 'SELECT 1 FROM suscripciones'],
  ])('con %s, "%s" falla por privilegio', async function (variable, sentencia) {
    const cliente = new pg.Client({ connectionString: urlDe(variable) });
    await cliente.connect();
    try {
      expect(await codigoDeError(cliente.query(sentencia))).toBe(PRIVILEGIO_INSUFICIENTE);
    } finally {
      await cliente.end();
    }
  });

  it('la función comprueba la sesión y es SECURITY DEFINER con search_path fijo y sin PUBLIC', async function () {
    const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL_PLATAFORMA') });
    await cliente.connect();
    try {
      const { rows } = await cliente.query(
        "SELECT registrar_suscripcion_empresa('inexistente', 1, 1, '2026-01-01', 1) AS resultado",
      );
      expect(rows).toEqual([{ resultado: null }]);
    } finally {
      await cliente.end();
    }
    const { rows } = await poolPropietario().query(
      `SELECT p.prosecdef AS definer, p.proconfig AS config,
              EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0) AS publica
       FROM pg_proc p WHERE p.oid = 'registrar_suscripcion_empresa(text,integer,integer,date,numeric)'::regprocedure`,
    );
    expect(rows).toEqual([
      { definer: true, config: ['search_path=pg_catalog, pg_temp'], publica: false },
    ]);
  });

  it('la reversión se detiene con datos y, sin ellos, permite volver a aplicar la migración', async function () {
    function leerReversion(nombre: string): string {
      return readFileSync(join(PRISMA, 'reversiones', `${nombre}.sql`), 'utf8');
    }
    function leerMigracion(nombre: string): string {
      return readFileSync(join(PRISMA, 'migrations', nombre, 'migration.sql'), 'utf8');
    }
    const reversion = leerReversion(NOMBRE_MIGRACION);
    await registrar(await nuevaEmpresa(), contrato()).expect(200);
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      expect(await codigoDeError(cliente.query(reversion))).toBe(CHEQUEO);
      await cliente.query('ROLLBACK');
      for (const posterior of [MIGRACION_COBROS, MIGRACION_CICLOS, MIGRACION_CIERRE]) {
        await cliente.query('BEGIN');
        expect(await codigoDeError(cliente.query(leerReversion(posterior)))).toBe(CHEQUEO);
        await cliente.query('ROLLBACK');
      }
      await cliente.query('BEGIN');
      await cliente.query('ALTER TABLE eventos_estado_empresa DISABLE TRIGGER USER');
      await cliente.query(
        `DELETE FROM eventos_estado_empresa
         WHERE origen <> 'operador' OR accion = 'convertida_manual'`,
      );
      await cliente.query('ALTER TABLE eventos_estado_empresa ENABLE TRIGGER USER');
      for (const tabla of [
        'avisos_suscripcion',
        'saldos_suscripcion',
        'terminaciones_suscripcion',
        'cobros_suscripcion',
      ]) {
        await cliente.query(`ALTER TABLE ${tabla} DISABLE TRIGGER USER`);
        await cliente.query(`DELETE FROM ${tabla}`);
      }
      await cliente.query('ALTER TABLE suscripciones DISABLE TRIGGER USER');
      await cliente.query('DELETE FROM suscripciones');
      await cliente.query('DELETE FROM planes');
      await cliente.query(
        `UPDATE operadores_plataforma SET permisos = array_remove(permisos, $1)`,
        [REGISTRAR],
      );
      await cliente.query('ALTER TABLE suscripciones ENABLE TRIGGER USER');
      await cliente.query(leerReversion(MIGRACION_TERMINACIONES));
      await cliente.query(leerReversion(MIGRACION_CIERRE));
      await cliente.query(leerReversion(MIGRACION_CICLOS));
      const fotos = await cliente.query(
        `SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_fotos_limite_plan' ORDER BY 1`,
      );
      expect(fotos.rows).toHaveLength(2);
      await cliente.query(leerReversion(MIGRACION_COBROS));
      await cliente.query(reversion);
      const sinTablas = await cliente.query<{ tabla: string | null }>(
        "SELECT to_regclass('suscripciones')::text AS tabla",
      );
      expect(sinTablas.rows).toEqual([{ tabla: null }]);
      await cliente.query(leerMigracion(NOMBRE_MIGRACION));
      await cliente.query(leerMigracion(MIGRACION_COBROS));
      await cliente.query(leerMigracion(MIGRACION_CICLOS));
      await cliente.query(leerMigracion(MIGRACION_CIERRE));
      await cliente.query(leerMigracion(MIGRACION_TERMINACIONES));
      const concedidos = await cliente.query(
        `SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
         WHERE c.relname IN ('planes', 'planes_id_seq', 'suscripciones', 'suscripciones_id_seq',
                             'cobros_suscripcion', 'cobros_suscripcion_id_seq',
                             'saldos_suscripcion', 'saldos_suscripcion_id_seq',
                             'avisos_suscripcion', 'avisos_suscripcion_id_seq',
                             'terminaciones_suscripcion', 'terminaciones_suscripcion_id_seq',
                             'pruebas_correo_cobros', 'pruebas_correo_cobros_id_seq')
           AND a.grantee <> c.relowner`,
      );
      expect(concedidos.rows).toEqual([]);
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }
  });
});
