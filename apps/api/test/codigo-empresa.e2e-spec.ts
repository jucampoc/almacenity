import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import {
  MENSAJE_CODIGO_EMPRESA_OCUPADO,
  MENSAJE_CODIGO_EMPRESA_RETIRADO,
  MENSAJE_CODIGO_EMPRESA_YA_ASIGNADO,
} from './../src/plataforma/empresas/empresas-plataforma.service';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E } from './dominio-e2e';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { poolPropietario } from './propietario';

const FRASE = 'frase de acceso de códigos de empresa e2e';
const MIGRACION = join(
  __dirname,
  '../prisma/migrations/20270111120000_codigo_empresa/migration.sql',
);
const RESERVADOS = ['www', 'api', 'admin', 'app', 'mail', 'status'];
const PRIVILEGIO_INSUFICIENTE = '42501';
const CHEQUEO = '23514';

interface FilaRegistro {
  codigo: string;
  empresaId: number | null;
  origen: string;
  asignadoPor: number | null;
  asignadoEn: Date;
  retiradoEn: Date | null;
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

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function identificadorLargo(): string {
  return `pendiente-${sufijo()}-${'x'.repeat(30)}`;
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

async function codigoDe(id: number): Promise<string | null> {
  const { rows } = await poolPropietario().query<{ codigo: string | null }>(
    'SELECT codigo_empresa AS "codigo" FROM empresas WHERE id = $1',
    [id],
  );
  return rows[0].codigo;
}

async function registro(codigo: string): Promise<FilaRegistro | undefined> {
  const { rows } = await poolPropietario().query<FilaRegistro>(
    `SELECT codigo, empresa_id AS "empresaId", origen, asignado_por AS "asignadoPor",
            asignado_en AS "asignadoEn", retirado_en AS "retiradoEn"
     FROM codigos_empresa WHERE codigo = $1`,
    [codigo],
  );
  return rows[0];
}

async function registroDeEmpresa(empresaId: number): Promise<FilaRegistro[]> {
  const { rows } = await poolPropietario().query<FilaRegistro>(
    `SELECT codigo, empresa_id AS "empresaId", origen, asignado_por AS "asignadoPor",
            asignado_en AS "asignadoEn", retirado_en AS "retiradoEn"
     FROM codigos_empresa WHERE empresa_id = $1`,
    [empresaId],
  );
  return rows;
}

describe('Código de empresa (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  const creadas: number[] = [];

  async function insertarEmpresa(identificador: string, subdominio?: string): Promise<number> {
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de códigos', $1, $2, now()) RETURNING id`,
      [identificador, subdominio ?? null],
    );
    creadas.push(rows[0].id);
    return rows[0].id;
  }

  async function operador(permisos: string[], mfa = true): Promise<{ id: number; sesion: string }> {
    const correo = `codigo.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador código', $1, $2, now(), $3::text[], now()) RETURNING id`,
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

  function asignar(sesion: string, empresaId: number, codigo: unknown) {
    return request(app.getHttpServer())
      .patch(`/api/plataforma/empresas/${empresaId}/codigo`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .send({ codigo });
  }

  function asignarDirecto(sesion: string, empresaId: number, codigo: string) {
    return conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
      const { rows } = await cliente.query<{ resultado: string | null }>(
        'SELECT public.asignar_codigo_empresa($1, $2, $3) AS "resultado"',
        [sha256(sesion), empresaId, codigo],
      );
      return rows[0].resultado;
    });
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  afterAll(async function () {
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  describe('migración', function () {
    it('la empresa interna toma su subdominio como código y queda en el registro', async function () {
      expect(await codigoDe(1)).toBe('principal');
      expect(await registro('principal')).toMatchObject({
        empresaId: 1,
        origen: 'subdominio_inicial',
        asignadoPor: null,
        retiradoEn: null,
      });
    });

    async function reaplicar(cliente: pg.PoolClient, antes: string[]) {
      await cliente.query('DROP TRIGGER "empresas_registrar_codigo_alta" ON "empresas"');
      await cliente.query('DROP FUNCTION "empresas_registrar_codigo_alta"()');
      await cliente.query('DROP TRIGGER "empresas_registrar_codigo" ON "empresas"');
      await cliente.query('DROP FUNCTION "empresas_registrar_codigo"()');
      await cliente.query('DROP FUNCTION "asignar_codigo_empresa"(text, integer, text)');
      await cliente.query('ALTER TABLE "empresas" DROP COLUMN "codigo_empresa"');
      await cliente.query('DROP TABLE "codigos_empresa"');
      await cliente.query('DROP FUNCTION "codigos_empresa_inmutables"()');
      for (const sentencia of antes) {
        await cliente.query(sentencia);
      }
      await cliente.query(readFileSync(MIGRACION, 'utf8'));
    }

    it('asigna el subdominio solo a las empresas cuyo valor cumple D146 y D21, sin normalizar los demás', async function () {
      const base = `mig-${sufijo()}`;
      const casos = {
        valido: `${base}-valido`,
        corto: 'ab',
        largo: `${base}-${'l'.repeat(40)}`,
        reservado: 'mail',
        mayusculas: `${base.toUpperCase()}-Viejo`,
      };
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        await reaplicar(cliente, [
          'ALTER TABLE "empresas" DROP CONSTRAINT "empresas_subdominio_check"',
          ...Object.entries(casos).map(function ([caso, subdominio]) {
            return `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
                    VALUES ('Migración ${caso}', '${base}-${caso}', '${subdominio}', now())`;
          }),
        ]);
        const { rows } = await cliente.query<{ subdominio: string; codigo: string | null }>(
          `SELECT subdominio, codigo_empresa AS "codigo" FROM empresas
           WHERE identificador LIKE $1`,
          [`${base}-%`],
        );
        function porSubdominio(a: { subdominio: string }, b: { subdominio: string }): number {
          return a.subdominio < b.subdominio ? -1 : 1;
        }
        expect([...rows].sort(porSubdominio)).toEqual(
          [
            { subdominio: casos.corto, codigo: null },
            { subdominio: casos.largo, codigo: null },
            { subdominio: casos.mayusculas, codigo: null },
            { subdominio: casos.reservado, codigo: null },
            { subdominio: casos.valido, codigo: casos.valido },
          ].sort(porSubdominio),
        );
        const registrados = await cliente.query<{ codigo: string; origen: string }>(
          `SELECT c.codigo, c.origen FROM codigos_empresa c JOIN empresas e ON e.id = c.empresa_id
           WHERE e.identificador LIKE $1`,
          [`${base}-%`],
        );
        expect(registrados.rows).toEqual([{ codigo: casos.valido, origen: 'subdominio_inicial' }]);
        const principal = await cliente.query<{ codigo: string }>(
          'SELECT codigo_empresa AS "codigo" FROM empresas WHERE id = 1',
        );
        expect(principal.rows[0].codigo).toBe('principal');
        const sinCodigoValido = await cliente.query<{ total: number }>(
          `SELECT count(*)::int AS "total" FROM empresas
           WHERE codigo_empresa IS NULL
             AND subdominio ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
             AND subdominio <> ALL ($1::text[])`,
          [RESERVADOS],
        );
        expect(sinCodigoValido.rows[0].total).toBe(0);
      } finally {
        await cliente.query('ROLLBACK');
        cliente.release();
      }
    });
  });

  describe('alta de empresas', function () {
    it('una empresa nueva con subdominio válido recibe ese código y queda registrado', async function () {
      const identificador = `alta-codigo-${sufijo()}`;
      const id = await insertarEmpresa(identificador);
      expect(await codigoDe(id)).toBe(identificador);
      expect(await registroDeEmpresa(id)).toEqual([
        expect.objectContaining({
          codigo: identificador,
          origen: 'alta',
          asignadoPor: null,
          retiradoEn: null,
        }),
      ]);
    });

    it.each([
      ['demasiado corto', 'ab'],
      ['de más de 40 caracteres', `largo-${'x'.repeat(40)}`],
    ])(
      'con un subdominio %s queda pendiente, sin código inventado ni registro',
      async function (_caso, base) {
        const identificador = base === 'ab' ? `c${randomBytes(1).toString('hex')[0]}` : base;
        const id = await insertarEmpresa(`alta-${sufijo()}`, identificador);
        expect(await codigoDe(id)).toBeNull();
        expect(await registroDeEmpresa(id)).toEqual([]);
      },
    );

    it('crear_empresa asigna el código válido o deja el alta pendiente del operador', async function () {
      const { sesion } = await operador(['plataforma.empresas.crear']);
      const valido = `funcion-${sufijo()}`;
      const largo = identificadorLargo();
      const creadasAhora = await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
        const ids: number[] = [];
        for (const identificador of [valido, largo]) {
          const { rows } = await cliente.query<{ resultado: string; empresaId: number }>(
            `SELECT resultado, empresa_id AS "empresaId" FROM public.crear_empresa($1, 'Por función', $2, $2)`,
            [sha256(sesion), identificador],
          );
          expect(rows[0].resultado).toBe('creada');
          ids.push(rows[0].empresaId);
        }
        return ids;
      });
      creadas.push(...creadasAhora);
      expect(await codigoDe(creadasAhora[0])).toBe(valido);
      expect(await codigoDe(creadasAhora[1])).toBeNull();
    });

    it('el alta no acepta un código explícito, ni válido ni reservado', async function () {
      for (const codigo of [`explicito-${sufijo()}`, 'admin']) {
        const error = await codigoDeError(
          poolPropietario().query(
            `INSERT INTO empresas (nombre, identificador, codigo_empresa, actualizado_en)
             VALUES ('Explícita', $1, $2, now())`,
            [`explicita-${sufijo()}`, codigo],
          ),
        );
        expect(error).toBe(CHEQUEO);
      }
    });

    it('un subdominio igual a un código retirado deja el alta pendiente', async function () {
      const retirado = `retirado-${sufijo()}`;
      const id = await insertarEmpresa(retirado);
      await borrarEmpresasDePrueba([id]);
      expect(await registro(retirado)).toMatchObject({
        empresaId: null,
        origen: 'alta',
        retiradoEn: expect.any(Date) as Date,
      });
      const nueva = await insertarEmpresa(retirado);
      expect(await codigoDe(nueva)).toBeNull();
    });

    it('cambiar después el subdominio no cambia el código', async function () {
      const identificador = `estable-${sufijo()}`;
      const id = await insertarEmpresa(identificador);
      const { sesion } = await operador(['plataforma.empresas.subdominio']);
      await request(app.getHttpServer())
        .patch(`/api/plataforma/empresas/${id}/subdominio`)
        .set('Host', HOST_PLATAFORMA_E2E)
        .set('Origin', ORIGEN_PLATAFORMA_E2E)
        .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
        .send({ subdominio: `otro-${identificador}` })
        .expect(200);
      expect(await codigoDe(id)).toBe(identificador);
    });
  });

  describe('asignación por un operador de plataforma', function () {
    it('el listado de plataforma muestra el código y los pendientes como null', async function () {
      const pendiente = await insertarEmpresa(identificadorLargo());
      const { sesion } = await operador(['plataforma.empresas.ver']);
      const respuesta = await request(app.getHttpServer())
        .get('/api/plataforma/empresas')
        .set('Host', HOST_PLATAFORMA_E2E)
        .set('Origin', ORIGEN_PLATAFORMA_E2E)
        .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
        .expect(200);
      const empresas = respuesta.body as { id: number; codigoEmpresa: string | null }[];
      expect(
        empresas.find(function (empresa) {
          return empresa.id === 1;
        })?.codigoEmpresa,
      ).toBe('principal');
      expect(
        empresas.find(function (empresa) {
          return empresa.id === pendiente;
        })?.codigoEmpresa,
      ).toBeNull();
    });

    it.each([
      ['mayúsculas', 'Bodega-Norte'],
      ['espacios', ' bodega-norte '],
      ['demasiado corto', 'ab'],
      ['demasiado largo', 'b'.repeat(41)],
      ['guion inicial', '-bodega'],
      ['guion final', 'bodega-'],
      ['guion bajo', 'bodega_norte'],
      ['tilde', 'bodéga'],
      ['número', 12345],
      ...RESERVADOS.map(function (reservado) {
        return ['reservado', reservado] as [string, string];
      }),
    ])('rechaza un código con %s (%j) sin cambiar nada', async function (_caso, codigo) {
      const id = await insertarEmpresa(identificadorLargo());
      const { sesion } = await operador(['plataforma.empresas.crear']);
      await asignar(sesion, id, codigo).expect(400);
      expect(await codigoDe(id)).toBeNull();
      expect(await registroDeEmpresa(id)).toEqual([]);
    });

    it('asigna un código válido a una empresa pendiente y registra quién y cuándo', async function () {
      const id = await insertarEmpresa(identificadorLargo());
      const { id: operadorId, sesion } = await operador(['plataforma.empresas.crear']);
      const codigo = `asignado-${sufijo()}`;
      const antes = Date.now();
      const respuesta = await asignar(sesion, id, codigo).expect(200);
      expect(respuesta.body).toEqual({ id, codigoEmpresa: codigo, asignado: true });
      expect(await codigoDe(id)).toBe(codigo);
      const fila = await registro(codigo);
      expect(fila).toMatchObject({
        empresaId: id,
        origen: 'operador',
        asignadoPor: operadorId,
        retiradoEn: null,
      });
      expect((fila as FilaRegistro).asignadoEn.getTime()).toBeGreaterThanOrEqual(antes - 5000);
      expect((fila as FilaRegistro).asignadoEn.getTime()).toBeLessThanOrEqual(Date.now() + 5000);

      const repetido = await asignar(sesion, id, codigo).expect(200);
      expect(repetido.body).toEqual({ id, codigoEmpresa: codigo, asignado: false });
      const otro = await asignar(sesion, id, `otro-${sufijo()}`).expect(409);
      expect((otro.body as { message: string }).message).toBe(MENSAJE_CODIGO_EMPRESA_YA_ASIGNADO);
      expect(await codigoDe(id)).toBe(codigo);
      expect(await registroDeEmpresa(id)).toHaveLength(1);
    });

    it('no reasigna el código de una empresa que ya lo tiene', async function () {
      const { sesion } = await operador(['plataforma.empresas.crear']);
      await asignar(sesion, 1, `nuevo-${sufijo()}`).expect(409);
      expect(await codigoDe(1)).toBe('principal');
    });

    it('rechaza un código en uso por otra empresa', async function () {
      const id = await insertarEmpresa(identificadorLargo());
      const { sesion } = await operador(['plataforma.empresas.crear']);
      const respuesta = await asignar(sesion, id, 'principal').expect(409);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_CODIGO_EMPRESA_OCUPADO);
      expect(await codigoDe(id)).toBeNull();
    });

    it('no reutiliza un código retirado, ni siquiera para la empresa que lo tenía', async function () {
      const retirado = `baja-${sufijo()}`;
      const anterior = await insertarEmpresa(retirado);
      await borrarEmpresasDePrueba([anterior]);
      const id = await insertarEmpresa(identificadorLargo());
      const { sesion } = await operador(['plataforma.empresas.crear']);
      const respuesta = await asignar(sesion, id, retirado).expect(409);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_CODIGO_EMPRESA_RETIRADO);
      expect(await codigoDe(id)).toBeNull();
      expect(await registro(retirado)).toMatchObject({ empresaId: null, origen: 'alta' });
    });

    it('el código de una empresa suspendida sigue ocupado', async function () {
      const identificador = `suspendida-${sufijo()}`;
      const id = await insertarEmpresa(identificador);
      await poolPropietario().query(
        `UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 1
         WHERE id = $1`,
        [id],
      );
      expect(await codigoDe(id)).toBe(identificador);
      const otra = await insertarEmpresa(identificadorLargo());
      const { sesion } = await operador(['plataforma.empresas.crear']);
      await asignar(sesion, otra, identificador).expect(409);
    });

    it('responde 404 si la empresa no existe', async function () {
      const { sesion } = await operador(['plataforma.empresas.crear']);
      await asignar(sesion, 999999, `fantasma-${sufijo()}`).expect(404);
      expect(await registro(`fantasma-${sufijo()}`)).toBeUndefined();
    });

    it('sin el permiso o sin MFA responde 403 y no asigna nada', async function () {
      const id = await insertarEmpresa(identificadorLargo());
      const sinPermiso = await operador([
        'plataforma.empresas.ver',
        'plataforma.empresas.subdominio',
      ]);
      const sinMfa = await operador(['plataforma.empresas.crear'], false);
      await asignar(sinPermiso.sesion, id, `sin-permiso-${sufijo()}`).expect(403);
      await asignar(sinMfa.sesion, id, `sin-mfa-${sufijo()}`).expect(403);
      await request(app.getHttpServer())
        .patch(`/api/plataforma/empresas/${id}/codigo`)
        .set('Host', HOST_PLATAFORMA_E2E)
        .set('Origin', ORIGEN_PLATAFORMA_E2E)
        .send({ codigo: `sin-sesion-${sufijo()}` })
        .expect(401);
      expect(await codigoDe(id)).toBeNull();
    });

    it('la función rechaza sesiones sin MFA o sin permiso aunque se llame directamente', async function () {
      const id = await insertarEmpresa(identificadorLargo());
      const sinPermiso = await operador(['plataforma.empresas.ver']);
      const sinMfa = await operador(['plataforma.empresas.crear'], false);
      for (const sesion of [sinPermiso.sesion, sinMfa.sesion, 'x'.repeat(43)]) {
        expect(await asignarDirecto(sesion, id, `directo-${sufijo()}`)).toBeNull();
      }
      expect(await codigoDe(id)).toBeNull();
    });

    it('la función valida formato y reservados en el servidor', async function () {
      const id = await insertarEmpresa(identificadorLargo());
      const { sesion } = await operador(['plataforma.empresas.crear']);
      for (const codigo of ['Mayus', 'ab', ' espacio', 'con_guion', ...RESERVADOS]) {
        expect(await asignarDirecto(sesion, id, codigo)).toBe('invalido');
      }
      expect(await codigoDe(id)).toBeNull();
    });

    it('dos asignaciones simultáneas del mismo código: solo una lo obtiene', async function () {
      const primera = await insertarEmpresa(identificadorLargo());
      const segunda = await insertarEmpresa(identificadorLargo());
      const { sesion } = await operador(['plataforma.empresas.crear']);
      const disputado = `disputa-${sufijo()}`;
      const respuestas = await Promise.all([
        asignar(sesion, primera, disputado),
        asignar(sesion, segunda, disputado),
      ]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 409]);
      const conCodigo = [await codigoDe(primera), await codigoDe(segunda)].filter(Boolean);
      expect(conCodigo).toEqual([disputado]);
    });
  });

  describe('protecciones en la base', function () {
    it('el código asignado no se cambia ni se borra, ni siquiera con el rol propietario', async function () {
      for (const sentencia of [
        "UPDATE empresas SET codigo_empresa = 'otro-codigo' WHERE id = 1",
        'UPDATE empresas SET codigo_empresa = NULL WHERE id = 1',
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia))).toBe(CHEQUEO);
      }
      expect(await codigoDe(1)).toBe('principal');
    });

    it('un código pendiente no se escribe sin pasar por el registro', async function () {
      const id = await insertarEmpresa(identificadorLargo());
      for (const codigo of [`directo-${sufijo()}`, 'admin', 'Mayus']) {
        expect(
          await codigoDeError(
            poolPropietario().query('UPDATE empresas SET codigo_empresa = $2 WHERE id = $1', [
              id,
              codigo,
            ]),
          ),
        ).toBe(CHEQUEO);
      }
      expect(await codigoDe(id)).toBeNull();
    });

    it('el registro no se modifica ni se borra, ni siquiera con el rol propietario', async function () {
      for (const sentencia of [
        "UPDATE codigos_empresa SET codigo = 'cambiado' WHERE codigo = 'principal'",
        "UPDATE codigos_empresa SET retirado_en = now() WHERE codigo = 'principal'",
        "UPDATE codigos_empresa SET empresa_id = NULL WHERE codigo = 'principal'",
        "DELETE FROM codigos_empresa WHERE codigo = 'principal'",
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia))).toBe(CHEQUEO);
      }
      expect(await registro('principal')).toMatchObject({ empresaId: 1, retiradoEn: null });
    });

    it('el registro rechaza códigos inválidos o reservados', async function () {
      for (const codigo of ['ab', 'Mayus', ...RESERVADOS]) {
        expect(
          await codigoDeError(
            poolPropietario().query(
              "INSERT INTO codigos_empresa (codigo, empresa_id, origen) VALUES ($1, NULL, 'alta')",
              [codigo],
            ),
          ),
        ).toBe(CHEQUEO);
      }
    });

    it.each([
      ['DATABASE_URL', 'SELECT * FROM codigos_empresa'],
      ['DATABASE_URL', "UPDATE empresas SET codigo_empresa = 'x' WHERE id = 1"],
      ['DATABASE_URL', "SELECT public.asignar_codigo_empresa('x', 1, 'abc')"],
      ['DATABASE_URL_PLATAFORMA', 'SELECT * FROM codigos_empresa'],
      [
        'DATABASE_URL_PLATAFORMA',
        "INSERT INTO codigos_empresa (codigo, empresa_id, origen) VALUES ('libre-x', 1, 'alta')",
      ],
      ['DATABASE_URL_PLATAFORMA', "UPDATE empresas SET codigo_empresa = 'x' WHERE id = 1"],
      ['DATABASE_URL_OPERADORES_ADMIN', 'SELECT * FROM codigos_empresa'],
      ['DATABASE_URL_OPERADORES_ADMIN', "SELECT public.asignar_codigo_empresa('x', 1, 'abc')"],
    ])('con %s, "%s" falla por privilegio', async function (variable, sentencia) {
      const codigo = await conRol(variable, function (cliente) {
        return codigoDeError(cliente.query(sentencia));
      });
      expect(codigo).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it('asignar_codigo_empresa es SECURITY DEFINER del rol de migraciones, solo para el rol de plataforma', async function () {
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
         FROM pg_proc p WHERE p.oid = 'public.asignar_codigo_empresa(text, integer, text)'::regprocedure`,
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
      expect(rows[0].fuente).not.toMatch(
        /(?<!public\.)"(empresas|codigos_empresa|operador_con_permiso)"/,
      );
    });

    it('las funciones de trigger fijan su search_path y no son SECURITY DEFINER', async function () {
      const { rows } = await poolPropietario().query<{
        funcion: string;
        definidor: boolean;
        configuracion: string[];
      }>(
        `SELECT p.proname::text AS "funcion", p.prosecdef AS "definidor", p.proconfig AS "configuracion"
         FROM pg_proc p
         WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('empresas_registrar_codigo', 'empresas_registrar_codigo_alta',
                             'codigos_empresa_inmutables')
         ORDER BY 1`,
      );
      expect(rows).toEqual(
        [
          'codigos_empresa_inmutables',
          'empresas_registrar_codigo',
          'empresas_registrar_codigo_alta',
        ].map(function (funcion) {
          return {
            funcion,
            definidor: false,
            configuracion: ['search_path=public, pg_temp'],
          };
        }),
      );
    });
  });
});
