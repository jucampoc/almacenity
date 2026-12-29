import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import { CATALOGO_PERMISOS } from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from './../src/comun/decoradores/plataforma.decorator';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { MENSAJE_PERMISO_PLATAFORMA } from './../src/plataforma/autenticacion/mensajes-plataforma';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { PERMISOS_PLATAFORMA } from './../src/plataforma/permisos/catalogo-permisos-plataforma';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E } from './dominio-e2e';
import { poolPropietario } from './propietario';

const FRASE = 'frase de acceso con permisos e2e';

@ControladorPlataforma()
@Controller('plataforma/prueba-sin-permiso')
class PruebaSinPermisoController {
  @Get()
  operar() {
    return { ok: true };
  }
}

@ControladorPlataforma()
@Controller('plataforma/prueba-permiso-ajeno')
class PruebaPermisoAjenoController {
  @PermisoPlataforma('permisos.administrar')
  @Get()
  operar() {
    return { ok: true };
  }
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

describe('Permisos de plataforma (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;

  async function operador(permisos: string[]): Promise<{ id: number; sesion: string }> {
    const correo = `permisos.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador permisos', $1, $2, now(), $3::text[], now()) RETURNING id`,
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

  function consultar(ruta: string, sesion: string) {
    return request(app.getHttpServer())
      .get(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [PruebaSinPermisoController, PruebaPermisoAjenoController],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  afterAll(async function () {
    await app.close();
  });

  it('un operador sin el permiso recibe 403 aunque tenga MFA completo', async function () {
    const { sesion } = await operador(['plataforma.empresas.crear']);
    const respuesta = await consultar('/api/plataforma/empresas', sesion).expect(403);
    expect(respuesta.body).toMatchObject({ message: MENSAJE_PERMISO_PLATAFORMA });
    const sinNada = await operador([]);
    await consultar('/api/plataforma/empresas', sinNada.sesion).expect(403);
  });

  it('con el permiso lista las empresas solo con campos de identificación', async function () {
    const { sesion } = await operador(['plataforma.empresas.ver']);
    const respuesta = await consultar('/api/plataforma/empresas', sesion).expect(200);
    const empresas = respuesta.body as Record<string, unknown>[];
    expect(empresas.length).toBeGreaterThan(0);
    for (const empresa of empresas) {
      expect(Object.keys(empresa).sort()).toEqual(
        [
          'activa',
          'codigoEmpresa',
          'creadoEn',
          'estadoOperativo',
          'id',
          'identificador',
          'interna',
          'nombre',
          'situacionSuscripcion',
          'subdominio',
          'suscripcion',
          'suspendidaPorImpago',
          'versionEstado',
        ].sort(),
      );
    }
    const { rows } = await poolPropietario().query<{ id: number }>(
      'SELECT id FROM empresas ORDER BY id',
    );
    expect(
      empresas.map(function (empresa) {
        return empresa.id;
      }),
    ).toEqual(
      rows.map(function (fila) {
        return fila.id;
      }),
    );
  });

  it('sin MFA completo la ruta con permiso responde MFA pendiente', async function () {
    const correo = `permisos.${randomBytes(6).toString('hex')}@prueba.co`;
    await poolPropietario().query(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador permisos', $1, $2, now(), ARRAY['plataforma.empresas.ver'], now())`,
      [correo, hashFrase],
    );
    const inicio = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    const respuesta = await consultar('/api/plataforma/empresas', cookieDe(inicio)).expect(403);
    expect(respuesta.body).toMatchObject({ codigo: 'MFA_PENDIENTE' });
  });

  it('una ruta de plataforma sin permiso declarado, o con uno fuera del catálogo, se rechaza', async function () {
    const deReclamos = function (permiso: string) {
      return /^plataforma\.(reclamos|recuperaciones|avisos_vinculo|cola_correo)\./.test(permiso);
    };
    const deDominios = function (permiso: string) {
      return permiso === 'plataforma.dominios.gestionar';
    };
    for (const permisos of [
      PERMISOS_PLATAFORMA.filter(deReclamos),
      PERMISOS_PLATAFORMA.filter(deDominios),
      PERMISOS_PLATAFORMA.filter(function (permiso) {
        return !deReclamos(permiso) && !deDominios(permiso);
      }),
    ]) {
      const { sesion } = await operador(permisos);
      await consultar('/api/plataforma/prueba-sin-permiso', sesion).expect(403);
      await consultar('/api/plataforma/prueba-permiso-ajeno', sesion).expect(403);
    }
  });

  it('retirar el permiso aplica en la siguiente petición', async function () {
    const { id, sesion } = await operador(['plataforma.empresas.ver']);
    await consultar('/api/plataforma/empresas', sesion).expect(200);
    await poolPropietario().query(
      "UPDATE operadores_plataforma SET permisos = '{}', actualizado_en = now() WHERE id = $1",
      [id],
    );
    await consultar('/api/plataforma/empresas', sesion).expect(403);
  });

  it('el catálogo de operador no comparte códigos con el de empresas', function () {
    const empresa = new Set<string>(
      CATALOGO_PERMISOS.map(function (permiso) {
        return permiso.codigo;
      }),
    );
    expect(
      PERMISOS_PLATAFORMA.filter(function (permiso) {
        return empresa.has(permiso);
      }),
    ).toEqual([]);
    expect(PERMISOS_PLATAFORMA).not.toContain('permisos.administrar');
  });

  it('ningún permiso de operador aparece en los permisos de una empresa', async function () {
    const { rows } = await poolPropietario().query<{ total: number }>(
      'SELECT count(*)::int AS "total" FROM rol_permisos WHERE permiso = ANY($1::text[])',
      [[...PERMISOS_PLATAFORMA]],
    );
    expect(rows[0].total).toBe(0);
  });

  it('la base rechaza permisos fuera del catálogo de operador, también con el rol propietario', async function () {
    for (const permisos of [['permisos.administrar'], ['usuarios.gestionar'], ['plataforma.x']]) {
      await expect(
        poolPropietario().query(
          `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, permisos, actualizado_en)
           VALUES ('Operador', $1, $2, $3::text[], now())`,
          [`permisos.${randomBytes(6).toString('hex')}@prueba.co`, hashFrase, permisos],
        ),
      ).rejects.toBeDefined();
    }
  });

  it.each([
    [
      'DATABASE_URL_PLATAFORMA',
      "UPDATE operadores_plataforma SET permisos = '{plataforma.empresas.ver}'",
    ],
    ['DATABASE_URL', 'SELECT permisos FROM operadores_plataforma'],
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
    expect(codigo).toBe('42501');
  });
});
