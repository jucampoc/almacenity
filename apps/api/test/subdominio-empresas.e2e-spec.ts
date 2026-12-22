import { sesionCuentaE2e } from './sesion-cuenta-e2e';
import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';

import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E, hostDeEmpresa } from './dominio-e2e';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso de subdominios e2e';
const PREFIJO_TELEFONO = '3990111';
const CONTRASENA_EMPRESA = 'clave-subdominio-e2e';
const MIGRACION = join(
  __dirname,
  '../prisma/migrations/20270102120000_subdominio_empresas/migration.sql',
);
const RESERVADOS = ['www', 'api', 'admin', 'app', 'mail', 'status'];
const PRIVILEGIO_INSUFICIENTE = '42501';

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

describe('Subdominio, identificador y empresa interna (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let hashFrase: string;
  let tokenDueno: string;
  let empresaPrueba: { id: number; identificador: string };
  const creadas: number[] = [];

  async function operador(permisos: string[], mfa = true): Promise<{ id: number; sesion: string }> {
    const correo = `subdominio.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador subdominio', $1, $2, now(), $3::text[], now()) RETURNING id`,
      [correo, hashFrase, permisos],
    );
    const inicio = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    const previa = cookieDe(inicio);
    if (!mfa) {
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

  function cambiar(sesion: string, empresaId: number, subdominio: unknown) {
    return request(app.getHttpServer())
      .patch(`/api/plataforma/empresas/${empresaId}/subdominio`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .send({ subdominio });
  }

  async function subdominioDe(id: number): Promise<string> {
    const { rows } = await poolPropietario().query<{ subdominio: string }>(
      'SELECT subdominio FROM empresas WHERE id = $1',
      [id],
    );
    return rows[0].subdominio;
  }

  async function auditoria(empresaId: number) {
    const { rows } = await poolPropietario().query<{
      operador: number;
      anterior: string;
      nuevo: string;
    }>(
      `SELECT operador_id AS "operador", anterior, nuevo FROM cambios_subdominio_empresa
       WHERE empresa_id = $1 ORDER BY id`,
      [empresaId],
    );
    return rows;
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await prisma.usuario.create({
      data: {
        nombre: 'Dueño subdominio e2e',
        telefono: `${PREFIJO_TELEFONO}001`,
        ...(await asignacionDeRol('dueno')),
        contrasenaHash: await hash(CONTRASENA_EMPRESA, 4),
      },
    });
    tokenDueno = await sesionCuentaE2e(app, `${PREFIJO_TELEFONO}001`);
    const identificador = `subdominio-${randomBytes(4).toString('hex')}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, actualizado_en)
       VALUES ('Empresa de subdominios', $1, now()) RETURNING id`,
      [identificador],
    );
    empresaPrueba = { id: rows[0].id, identificador };
    creadas.push(rows[0].id);
  });

  afterAll(async function () {
    if ((await subdominioDe(1)) !== 'principal') {
      const { sesion } = await operador(['plataforma.empresas.subdominio']);
      await cambiar(sesion, 1, 'principal').expect(200);
    }
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  describe('migración', function () {
    it('el subdominio copia el identificador y solo la empresa 1 es interna', async function () {
      const { rows } = await poolPropietario().query<{
        id: number;
        identificador: string;
        subdominio: string;
        interna: boolean;
      }>(
        'SELECT id, identificador, subdominio, interna FROM empresas WHERE id IN (1, $1) ORDER BY id',
        [empresaPrueba.id],
      );
      expect(rows).toEqual([
        { id: 1, identificador: 'principal', subdominio: 'principal', interna: true },
        {
          id: empresaPrueba.id,
          identificador: empresaPrueba.identificador,
          subdominio: empresaPrueba.identificador,
          interna: false,
        },
      ]);
    });

    async function reaplicar(cliente: pg.PoolClient, antes?: string) {
      await cliente.query('DROP TRIGGER "empresas_proteger_identidad" ON "empresas"');
      await cliente.query('DROP FUNCTION "empresas_proteger_identidad"()');
      await cliente.query('DROP FUNCTION "cambiar_subdominio_empresa"(text, integer, text)');
      await cliente.query('DROP FUNCTION "operador_con_permiso"(text, text)');
      await cliente.query('DROP TABLE "cambios_subdominio_empresa"');
      await cliente.query('DROP FUNCTION "cambios_subdominio_empresa_inmutables"()');
      await cliente.query('ALTER TABLE "empresas" DROP COLUMN "subdominio", DROP COLUMN "interna"');
      if (antes) {
        await cliente.query(antes);
      }
      await cliente.query(readFileSync(MIGRACION, 'utf8'));
    }

    it('repetida sobre una base con datos deja el mismo estado', async function () {
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        const antes = await cliente.query(
          'SELECT id, subdominio, interna FROM empresas ORDER BY id',
        );
        await reaplicar(cliente);
        const despues = await cliente.query<{ id: number; subdominio: string; interna: boolean }>(
          'SELECT id, identificador AS subdominio, interna FROM empresas ORDER BY id',
        );
        const copiado = await cliente.query<{ distintos: number }>(
          'SELECT count(*)::int AS "distintos" FROM empresas WHERE subdominio <> identificador',
        );
        expect(copiado.rows[0].distintos).toBe(0);
        expect(
          despues.rows.filter(function (fila) {
            return fila.interna;
          }),
        ).toEqual([{ id: 1, subdominio: 'principal', interna: true }]);
        expect(despues.rows).toHaveLength(antes.rows.length);
      } finally {
        await cliente.query('ROLLBACK');
        cliente.release();
      }
    });

    it.each(['admin', 'www'])(
      'se detiene sin cambiar nada si un identificador existente es reservado (%s)',
      async function (reservado) {
        const cliente = await poolPropietario().connect();
        try {
          await cliente.query('BEGIN');
          await cliente.query('SAVEPOINT antes');
          const error = await codigoDeError(
            reaplicar(
              cliente,
              `UPDATE empresas SET identificador = '${reservado}' WHERE id = ${empresaPrueba.id}`,
            ),
          );
          expect(error).toBe('23514');
          await cliente.query('ROLLBACK TO SAVEPOINT antes');
          const { rows } = await cliente.query<{ subdominio: string }>(
            'SELECT subdominio FROM empresas WHERE id = $1',
            [empresaPrueba.id],
          );
          expect(rows[0].subdominio).toBe(empresaPrueba.identificador);
        } finally {
          await cliente.query('ROLLBACK');
          cliente.release();
        }
      },
    );
  });

  describe('resolución por subdominio', function () {
    it('las URL existentes siguen resolviendo y el cambio mueve la empresa al subdominio nuevo', async function () {
      await request(app.getHttpServer())
        .get('/api/configuracion/publica')
        .set('Host', hostDeEmpresa('principal'))
        .expect(200);
      await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', hostDeEmpresa('principal'))
        .set('Authorization', `Bearer ${tokenDueno}`)
        .expect(200);

      const nuevo = `bodega-${randomBytes(3).toString('hex')}`;
      const { sesion } = await operador(['plataforma.empresas.subdominio']);
      await cambiar(sesion, 1, nuevo).expect(200, { id: 1, subdominio: nuevo, cambiado: true });
      try {
        await request(app.getHttpServer())
          .get('/api/configuracion/publica')
          .set('Host', hostDeEmpresa('principal'))
          .expect(404);
        await request(app.getHttpServer())
          .get('/api/configuracion/publica')
          .set('Host', hostDeEmpresa(nuevo))
          .expect(200);
        await request(app.getHttpServer())
          .get('/api/seguridad/perfil')
          .set('Host', hostDeEmpresa('principal'))
          .set('Authorization', `Bearer ${tokenDueno}`)
          .expect(401);
        await request(app.getHttpServer())
          .get('/api/seguridad/perfil')
          .set('Host', hostDeEmpresa(nuevo))
          .set('Authorization', `Bearer ${tokenDueno}`)
          .expect(200);
        const { rows } = await poolPropietario().query<{ identificador: string }>(
          'SELECT identificador FROM empresas WHERE id = 1',
        );
        expect(rows[0].identificador).toBe('principal');
      } finally {
        await cambiar(sesion, 1, 'principal').expect(200);
      }
      await request(app.getHttpServer())
        .get('/api/configuracion/publica')
        .set('Host', hostDeEmpresa('principal'))
        .expect(200);
    });
  });

  describe('cambio de subdominio', function () {
    it('solo un operador con el permiso y MFA lo cambia, y deja auditoría', async function () {
      const sinPermiso = await operador(['plataforma.empresas.ver']);
      await cambiar(sinPermiso.sesion, empresaPrueba.id, 'otro-nombre').expect(403);
      const sinMfa = await operador(['plataforma.empresas.subdominio'], false);
      await cambiar(sinMfa.sesion, empresaPrueba.id, 'otro-nombre').expect(403);
      expect(await subdominioDe(empresaPrueba.id)).toBe(empresaPrueba.identificador);
      expect(await auditoria(empresaPrueba.id)).toEqual([]);

      const conPermiso = await operador(['plataforma.empresas.subdominio']);
      const nuevo = `nuevo-${randomBytes(3).toString('hex')}`;
      await cambiar(conPermiso.sesion, empresaPrueba.id, `  ${nuevo.toUpperCase()} `).expect(200, {
        id: empresaPrueba.id,
        subdominio: nuevo,
        cambiado: true,
      });
      await cambiar(conPermiso.sesion, empresaPrueba.id, nuevo).expect(200, {
        id: empresaPrueba.id,
        subdominio: nuevo,
        cambiado: false,
      });
      expect(await auditoria(empresaPrueba.id)).toEqual([
        { operador: conPermiso.id, anterior: empresaPrueba.identificador, nuevo },
      ]);
      await cambiar(conPermiso.sesion, empresaPrueba.id, empresaPrueba.identificador).expect(200);
    });

    it('el permiso de desarrollador también autoriza el cambio en la función SQL', async function () {
      const desarrollador = await operador(['plataforma.desarrollador']);
      const nuevo = `desarrollador-${randomBytes(3).toString('hex')}`;
      await cambiar(desarrollador.sesion, empresaPrueba.id, nuevo).expect(200, {
        id: empresaPrueba.id,
        subdominio: nuevo,
        cambiado: true,
      });
      expect(await auditoria(empresaPrueba.id)).toEqual([
        { operador: desarrollador.id, anterior: empresaPrueba.identificador, nuevo },
      ]);
    });

    it.each([...RESERVADOS, 'con espacio', '-inicio', 'fin-', 'ñandú', 'a'.repeat(64), 'a.b', ''])(
      'rechaza el subdominio inválido o reservado %p sin cambiar nada',
      async function (valor) {
        const { sesion } = await operador(['plataforma.empresas.subdominio']);
        await cambiar(sesion, empresaPrueba.id, valor).expect(400);
        expect(await subdominioDe(empresaPrueba.id)).toBe(empresaPrueba.identificador);
      },
    );

    it('rechaza un subdominio ocupado y una empresa inexistente', async function () {
      const { sesion } = await operador(['plataforma.empresas.subdominio']);
      await cambiar(sesion, empresaPrueba.id, 'principal').expect(409);
      await cambiar(sesion, 999999, 'libre-e2e').expect(404);
      expect(await subdominioDe(empresaPrueba.id)).toBe(empresaPrueba.identificador);
    });

    it('dos cambios simultáneos al mismo subdominio: solo uno lo obtiene', async function () {
      const { sesion } = await operador(['plataforma.empresas.subdominio']);
      const { rows } = await poolPropietario().query<{ id: number }>(
        `INSERT INTO empresas (nombre, identificador, actualizado_en)
         VALUES ('Otra de subdominios', $1, now()) RETURNING id`,
        [`otra-${randomBytes(4).toString('hex')}`],
      );
      creadas.push(rows[0].id);
      const disputado = `disputa-${randomBytes(3).toString('hex')}`;
      const respuestas = await Promise.all([
        cambiar(sesion, empresaPrueba.id, disputado),
        cambiar(sesion, rows[0].id, disputado),
      ]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 409]);
      const ganadora = respuestas[0].status === 200 ? empresaPrueba.id : rows[0].id;
      await cambiar(
        sesion,
        ganadora,
        ganadora === empresaPrueba.id ? empresaPrueba.identificador : `vuelta-${disputado}`,
      ).expect(200);
    });

    it('la función rechaza sesiones sin MFA o sin permiso aunque se llame directamente', async function () {
      const sinPermiso = await operador(['plataforma.empresas.ver']);
      const sinMfa = await operador(['plataforma.empresas.subdominio'], false);
      for (const sesion of [sinPermiso.sesion, sinMfa.sesion, 'x'.repeat(43)]) {
        const resultado = await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
          const { rows } = await cliente.query<{ resultado: string | null }>(
            'SELECT public.cambiar_subdominio_empresa($1, $2, $3) AS "resultado"',
            [sha256(sesion), empresaPrueba.id, 'directo-e2e'],
          );
          return rows[0].resultado;
        });
        expect(resultado).toBeNull();
      }
      expect(await subdominioDe(empresaPrueba.id)).toBe(empresaPrueba.identificador);
    });
  });

  describe('protecciones en la base', function () {
    it.each([
      ['cambiar el identificador', 'UPDATE empresas SET identificador = $2 WHERE id = $1', true],
      [
        'quitar la marca interna',
        "UPDATE empresas SET interna = false WHERE id = 1 AND $1 > 0 AND $2 <> ''",
        true,
      ],
      [
        'poner la marca interna en otra empresa',
        "UPDATE empresas SET interna = true WHERE id = $1 AND $2 <> ''",
        true,
      ],
      [
        'subdominio reservado',
        "UPDATE empresas SET subdominio = 'admin' WHERE id = $1 AND $2 <> ''",
        true,
      ],
      [
        'subdominio duplicado',
        "UPDATE empresas SET subdominio = 'principal' WHERE id = $1 AND $2 <> ''",
        true,
      ],
    ])('el rol propietario no puede %s', async function (_caso, sentencia) {
      const error = await codigoDeError(
        poolPropietario().query(sentencia, [empresaPrueba.id, 'otro-identificador']),
      );
      expect(['23514', '23505']).toContain(error);
    });

    it('una empresa nueva no nace interna', async function () {
      const error = await codigoDeError(
        poolPropietario().query(
          `INSERT INTO empresas (nombre, identificador, interna, actualizado_en)
           VALUES ('Interna falsa', $1, true, now())`,
          [`falsa-${randomBytes(3).toString('hex')}`],
        ),
      );
      expect(error).toBe('23514');
    });

    it('la auditoría no se modifica ni se borra, ni siquiera con el rol propietario', async function () {
      for (const sentencia of [
        "UPDATE cambios_subdominio_empresa SET nuevo = 'x'",
        'DELETE FROM cambios_subdominio_empresa',
      ]) {
        const { rows } = await poolPropietario().query<{ total: number }>(
          'SELECT count(*)::int AS "total" FROM cambios_subdominio_empresa',
        );
        if (rows[0].total > 0) {
          expect(await codigoDeError(poolPropietario().query(sentencia))).toBe('23514');
        }
      }
    });

    it.each([
      ['DATABASE_URL', 'UPDATE empresas SET subdominio = subdominio WHERE id = 1'],
      ['DATABASE_URL', 'UPDATE empresas SET interna = false WHERE id = 1'],
      ['DATABASE_URL', 'SELECT * FROM cambios_subdominio_empresa'],
      ['DATABASE_URL', "SELECT public.cambiar_subdominio_empresa('x', 1, 'y')"],
      ['DATABASE_URL_PLATAFORMA', 'UPDATE empresas SET subdominio = subdominio WHERE id = 1'],
      ['DATABASE_URL_PLATAFORMA', 'UPDATE empresas SET interna = false WHERE id = 1'],
      ['DATABASE_URL_PLATAFORMA', 'SELECT * FROM cambios_subdominio_empresa'],
      [
        'DATABASE_URL_PLATAFORMA',
        "INSERT INTO cambios_subdominio_empresa (empresa_id, operador_id, anterior, nuevo) VALUES (1, 1, 'a', 'b')",
      ],
      ['DATABASE_URL_PLATAFORMA', "SELECT public.operador_con_permiso('x', 'y')"],
      ['DATABASE_URL_OPERADORES_ADMIN', 'UPDATE empresas SET subdominio = subdominio WHERE id = 1'],
    ])('con %s, "%s" falla por privilegio', async function (variable, sentencia) {
      const codigo = await conRol(variable, function (cliente) {
        return codigoDeError(cliente.query(sentencia));
      });
      expect(codigo).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it('cambiar_subdominio_empresa es SECURITY DEFINER del rol de migraciones, solo para el rol de plataforma', async function () {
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
         FROM pg_proc p WHERE p.oid = 'public.cambiar_subdominio_empresa(text, integer, text)'::regprocedure`,
      );
      const migraciones = decodeURIComponent(new URL(urlDe('DATABASE_URL_MIGRACIONES')).username);
      const plataforma = decodeURIComponent(new URL(urlDe('DATABASE_URL_PLATAFORMA')).username);
      expect(rows[0]).toMatchObject({
        propietario: migraciones,
        definidor: true,
        configuracion: ['search_path=pg_catalog, pg_temp'],
        roles: [migraciones, plataforma].sort(),
      });
      expect(rows[0].fuente).not.toMatch(/\bEXECUTE\b/i);
      expect(rows[0].fuente).not.toMatch(/(?<!public\.)"(empresas|cambios_subdominio_empresa)"/);
      const interna = await poolPropietario().query<{ definidor: boolean; roles: string[] }>(
        `SELECT p.prosecdef AS "definidor",
                ARRAY(SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
                      FROM aclexplode(p.proacl) a ORDER BY 1) AS "roles"
         FROM pg_proc p WHERE p.oid = 'public.operador_con_permiso(text, text)'::regprocedure`,
      );
      expect(interna.rows[0]).toEqual({ definidor: false, roles: [migraciones] });
    });
  });
});
