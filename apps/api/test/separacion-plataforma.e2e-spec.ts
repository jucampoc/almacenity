import { encabezadosSesionE2e, sesionCuentaE2e } from './sesion-cuenta-e2e';
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';

import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion, PREFIJO_API } from './../src/comun/configurar-aplicacion';
import { CLAVE_RUTA_PLATAFORMA } from './../src/comun/decoradores/plataforma.decorator';
import type { PrismaClient } from './../src/generated/prisma/client';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import {
  DOMINIO_E2E,
  HOST_PLATAFORMA_E2E,
  ORIGEN_PLATAFORMA_E2E,
  HOST_CENTRAL_E2E,
  hostDeEmpresa,
} from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso de separación e2e';
const PREFIJO_TELEFONO = '3990101';
const CONTRASENA_EMPRESA = 'clave-separacion-e2e';
const HOST_EMPRESA = hostDeEmpresa('principal');
const TABLAS_PLATAFORMA = [
  'operadores_plataforma',
  'verificaciones_correo_operador',
  'sesiones_operador',
  'factores_totp_operador',
  'codigos_recuperacion_operador',
  'passkeys_operador',
  'desafios_webauthn_operador',
  'cambios_subdominio_empresa',
  'invitaciones_dueno',
  'eventos_estado_empresa',
  'codigos_empresa',
  'revisiones_reclamo_operador',
  'aprobaciones_reclamo_operador',
  'correcciones_vinculo_operador',
  'aprobaciones_correccion_operador',
  'reenvios_aviso_vinculo',
  'rechazos_reenvio_aviso',
  'rechazos_reenvio_suprimidos',
  'plazos_proveedor_correo',
  'cierres_aviso_vinculo',
  'reanudaciones_cola_correo',
  'rechazos_accion_soporte',
  'rechazos_accion_suprimidos',
  'detecciones_acceso',
  'planes',
  'suscripciones',
  'cobros_suscripcion',
  'saldos_suscripcion',
  'avisos_suscripcion',
  'terminaciones_suscripcion',
  'pruebas_correo_cobros',
  'revisiones_recuperacion_operador',
  'aprobaciones_recuperacion_operador',
  'dominios_empresa',
];
const LECTURA_PLATAFORMA = [
  'empresas',
  'operadores_plataforma',
  'planes',
  'suscripciones',
  'cobros_suscripcion',
  'saldos_suscripcion',
  'avisos_suscripcion',
  'terminaciones_suscripcion',
];
const RUTAS_PLATAFORMA = [
  'GET /api/plataforma/almacenamiento',
  'GET /api/plataforma/dominios/empresas',
  'GET /api/plataforma/dominios/empresas/:empresaId',
  'GET /api/plataforma/recuperaciones',
  'GET /api/plataforma/recuperaciones/:id',
  'POST /api/plataforma/dominios/empresas/:empresaId',
  'POST /api/plataforma/dominios/:id/verificacion',
  'POST /api/plataforma/dominios/:id/retiro',
  'POST /api/plataforma/recuperaciones/:id/revision',
  'POST /api/plataforma/recuperaciones/:id/aprobacion',
  'GET /api/plataforma/avisos-vinculo/en-revision',
  'GET /api/plataforma/cola-correo',
  'GET /api/plataforma/correo-cobros',
  'GET /api/plataforma/correcciones-vinculo',
  'GET /api/plataforma/correcciones-vinculo/:id',
  'GET /api/plataforma/correcciones-vinculo/solicitudes',
  'GET /api/plataforma/correcciones-vinculo/solicitudes/:id',
  'GET /api/plataforma/empresas',
  'GET /api/plataforma/empresas/:id',
  'GET /api/plataforma/empresas/:id/suscripciones',
  'GET /api/plataforma/empresas/:id/cobros/periodo',
  'GET /api/plataforma/metricas-auditoria',
  'GET /api/plataforma/mfa',
  'GET /api/plataforma/planes',
  'GET /api/plataforma/rechazos-telefono',
  'GET /api/plataforma/reclamos',
  'GET /api/plataforma/reclamos/:id',
  'GET /api/plataforma/sesion',
  'PATCH /api/plataforma/empresas/:id/codigo',
  'PATCH /api/plataforma/empresas/:id/subdominio',
  'POST /api/plataforma/avisos-vinculo/:id/cierre',
  'POST /api/plataforma/avisos-vinculo/:id/reenvio',
  'POST /api/plataforma/cola-correo/:id/reanudacion',
  'POST /api/plataforma/correcciones-vinculo/:id/aprobacion',
  'POST /api/plataforma/correcciones-vinculo/revinculaciones',
  'POST /api/plataforma/correcciones-vinculo/separaciones',
  'POST /api/plataforma/empresas',
  'POST /api/plataforma/empresas/:id/invitaciones',
  'POST /api/plataforma/empresas/:id/reactivar',
  'POST /api/plataforma/empresas/:id/cobros',
  'POST /api/plataforma/empresas/:id/cobros/:cobroId/anulacion',
  'POST /api/plataforma/empresas/:id/suscripcion',
  'POST /api/plataforma/empresas/:id/suscripcion/reemplazo',
  'POST /api/plataforma/empresas/:id/suscripcion/terminacion',
  'POST /api/plataforma/empresas/:id/suscripcion/terminacion/anulacion',
  'POST /api/plataforma/empresas/:id/suspension-manual',
  'POST /api/plataforma/correo-cobros/prueba',
  'POST /api/plataforma/correo-cobros/prueba/confirmacion',
  'POST /api/plataforma/empresas/:id/suscripciones/:suscripcionId/saldos',
  'POST /api/plataforma/empresas/:id/saldos/:saldoId/anulacion',
  'POST /api/plataforma/empresas/:id/saldos/:saldoId/liquidacion',
  'POST /api/plataforma/empresas/:id/suspender',
  'POST /api/plataforma/mfa/codigos-recuperacion',
  'POST /api/plataforma/mfa/passkeys/opciones-reautenticacion',
  'POST /api/plataforma/mfa/passkeys/opciones-registro',
  'POST /api/plataforma/mfa/passkeys/reautenticacion',
  'POST /api/plataforma/mfa/passkeys/opciones-verificacion',
  'POST /api/plataforma/mfa/passkeys/registro',
  'POST /api/plataforma/mfa/passkeys/verificacion',
  'POST /api/plataforma/mfa/reautenticacion/totp',
  'POST /api/plataforma/mfa/recuperacion',
  'POST /api/plataforma/mfa/totp',
  'POST /api/plataforma/mfa/totp/confirmar',
  'POST /api/plataforma/mfa/totp/verificar',
  'POST /api/plataforma/reclamos/:id/aprobacion',
  'POST /api/plataforma/reclamos/:id/revision',
  'POST /api/plataforma/sesion/cerrar',
  'POST /api/plataforma/sesion/iniciar',
  'POST /api/plataforma/verificacion-correo',
];
const RUTAS_SOPORTE = [
  'GET /api/plataforma/almacenamiento',
  'GET /api/plataforma/dominios/empresas',
  'GET /api/plataforma/dominios/empresas/:empresaId',
  'GET /api/plataforma/recuperaciones',
  'GET /api/plataforma/recuperaciones/:id',
  'GET /api/plataforma/empresas/:id/suscripciones',
  'GET /api/plataforma/empresas/:id/cobros/periodo',
  'GET /api/plataforma/metricas-auditoria',
  'GET /api/plataforma/avisos-vinculo/en-revision',
  'GET /api/plataforma/cola-correo',
  'GET /api/plataforma/correo-cobros',
  'GET /api/plataforma/correcciones-vinculo',
  'GET /api/plataforma/correcciones-vinculo/:id',
  'GET /api/plataforma/correcciones-vinculo/solicitudes',
  'GET /api/plataforma/correcciones-vinculo/solicitudes/:id',
  'GET /api/plataforma/rechazos-telefono',
  'GET /api/plataforma/reclamos',
  'GET /api/plataforma/reclamos/:id',
];
const CAMPOS_PERMITIDOS = new Set([
  'operador',
  'id',
  'nombre',
  'correo',
  'mfaCompletado',
  'permisos',
  'venceEn',
  'totp',
  'codigosRecuperacionDisponibles',
  'passkeys',
  'identificador',
  'activa',
  'creadoEn',
  'subdominio',
  'codigoEmpresa',
  'interna',
  'empresaId',
  'estadoOperativo',
  'versionEstado',
  'repetido',
  'situacionSuscripcion',
  'suscripcion',
  'planId',
  'plan',
  'registradaEn',
  'suspendidaPorImpago',
  'precioPactadoCop',
  'limiteUsuarios',
  'limiteProductosActivos',
  'limiteAlmacenamientoBytes',
  'contratadaEl',
  'estadoComercial',
  'periodoPendienteDesde',
  'periodoPendienteHasta',
  'graciaHasta',
  'terminaEl',
]);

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

function clavesDe(valor: unknown, acumuladas: Set<string> = new Set()): Set<string> {
  if (Array.isArray(valor)) {
    valor.forEach(function (elemento) {
      clavesDe(elemento, acumuladas);
    });
  } else if (valor && typeof valor === 'object') {
    for (const [clave, contenido] of Object.entries(valor)) {
      acumuladas.add(clave);
      clavesDe(contenido, acumuladas);
    }
  }
  return acumuladas;
}

function rutasDePlataforma(app: NestExpressApplication): string[] {
  const descubrimiento = app.get(DiscoveryService);
  const escaner = app.get(MetadataScanner);
  const resultado = new Set<string>();
  for (const envoltorio of descubrimiento.getControllers()) {
    const clase = envoltorio.metatype as (new (...args: unknown[]) => unknown) | null;
    if (!clase || Reflect.getMetadata(CLAVE_RUTA_PLATAFORMA, clase) !== true) {
      continue;
    }
    const prototipo = clase.prototype as Record<string, unknown>;
    const base = Reflect.getMetadata(PATH_METADATA, clase) as string;
    for (const nombre of escaner.getAllMethodNames(prototipo)) {
      const manejador = prototipo[nombre] as object;
      const metodo = Reflect.getMetadata(METHOD_METADATA, manejador) as RequestMethod | undefined;
      if (metodo === undefined) {
        continue;
      }
      const ruta = Reflect.getMetadata(PATH_METADATA, manejador) as string;
      resultado.add(
        `${RequestMethod[metodo]} ${`/${[PREFIJO_API, base, ruta].join('/')}`
          .replace(/\/+/g, '/')
          .replace(/\/$/, '')}`,
      );
    }
  }
  return [...resultado].sort();
}

describe('Separación entre plataforma y empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let hashFrase: string;
  const tokens: Record<string, string> = {};

  async function sesionCompleta(): Promise<{ previa: string; completa: string }> {
    const correo = `separacion.${randomBytes(6).toString('hex')}@prueba.co`;
    await poolPropietario().query(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador separación', $1, $2, now(), ARRAY['plataforma.empresas.ver'], now())`,
      [correo, hashFrase],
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
    const segunda = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    return { previa: cookieDe(segunda), completa: cookieDe(confirmacion) };
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    const contrasenaHash = await hash(CONTRASENA_EMPRESA, 4);
    for (const [indice, rol] of ['dueno', 'desarrollador'].entries()) {
      const telefono = `${PREFIJO_TELEFONO}00${indice + 1}`;
      await prisma.usuario.create({
        data: {
          nombre: `Separación ${rol}`,
          telefono,
          ...(await asignacionDeRol(rol as 'dueno' | 'desarrollador')),
          contrasenaHash,
        },
      });
      tokens[rol] = await sesionCuentaE2e(app, telefono);
    }
  });

  afterAll(async function () {
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await app.close();
  });

  describe('sesiones y tokens', function () {
    it.each(['dueno', 'desarrollador'])(
      'el token de empresa del rol %s no sirve en ninguna ruta de plataforma, con o sin subdominio',
      async function (rol) {
        for (const ruta of ['/api/plataforma/sesion', '/api/plataforma/mfa']) {
          await request(app.getHttpServer())
            .get(ruta)
            .set('Host', HOST_PLATAFORMA_E2E)
            .set('Authorization', `Bearer ${tokens[rol]}`)
            .expect(401);
          await request(app.getHttpServer())
            .get(ruta)
            .set('Host', HOST_PLATAFORMA_E2E)
            .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${tokens[rol]}`)
            .expect(401);
          for (const host of [HOST_EMPRESA, DOMINIO_E2E]) {
            await request(app.getHttpServer())
              .get(ruta)
              .set('Host', host)
              .set('Authorization', `Bearer ${tokens[rol]}`)
              .expect(404);
          }
        }
        await request(app.getHttpServer())
          .post('/api/plataforma/mfa/codigos-recuperacion')
          .set('Host', HOST_PLATAFORMA_E2E)
          .set('Origin', ORIGEN_PLATAFORMA_E2E)
          .set('Authorization', `Bearer ${tokens[rol]}`)
          .expect(401);
      },
    );

    it('una sesión de plataforma con MFA completo no sirve en rutas de empresa, en ningún host', async function () {
      const { completa } = await sesionCompleta();
      for (const host of [HOST_EMPRESA, DOMINIO_E2E, HOST_PLATAFORMA_E2E, 'localhost']) {
        for (const ruta of [
          '/api/seguridad/perfil',
          '/api/seguridad/usuarios',
          '/api/inventario/productos',
        ]) {
          await request(app.getHttpServer())
            .get(ruta)
            .set('Host', host)
            .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${completa}`)
            .expect(401);
          await request(app.getHttpServer())
            .get(ruta)
            .set('Host', host)
            .set('Authorization', `Bearer ${completa}`)
            .expect(401);
        }
      }
    });

    it('el token de empresa junto a una cookie de plataforma válida no mezcla identidades', async function () {
      const { completa } = await sesionCompleta();
      const cookieDeEmpresa = encabezadosSesionE2e(tokens.dueno).Cookie;
      const plataforma = await request(app.getHttpServer())
        .get('/api/plataforma/sesion')
        .set('Host', HOST_PLATAFORMA_E2E)
        .set('Authorization', `Bearer ${tokens.dueno}`)
        .set('Cookie', `${cookieDeEmpresa}; ${NOMBRE_COOKIE_SEGURA}=${completa}`)
        .expect(200);
      expect(plataforma.body).not.toHaveProperty('rol');
      expect(JSON.stringify(plataforma.body)).not.toContain(PREFIJO_TELEFONO);

      const empresa = await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', HOST_CENTRAL_E2E)
        .set('Authorization', `Bearer ${tokens.dueno}`)
        .set('Cookie', `${cookieDeEmpresa}; ${NOMBRE_COOKIE_SEGURA}=${completa}`)
        .expect(200);
      expect(empresa.body).toMatchObject({ telefono: `${PREFIJO_TELEFONO}001` });
    });
  });

  describe('el host nunca autoriza', function () {
    it('el origen reservado sin sesión no da acceso a plataforma ni a empresas', async function () {
      await request(app.getHttpServer())
        .get('/api/plataforma/sesion')
        .set('Host', HOST_PLATAFORMA_E2E)
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/plataforma/mfa/codigos-recuperacion')
        .set('Host', HOST_PLATAFORMA_E2E)
        .set('Origin', ORIGEN_PLATAFORMA_E2E)
        .expect(401);
      await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', HOST_PLATAFORMA_E2E)
        .expect(401);
    });

    it('un subdominio de empresa con la cookie de plataforma no llega a las rutas de plataforma', async function () {
      const { completa, previa } = await sesionCompleta();
      for (const sesion of [completa, previa]) {
        for (const host of [HOST_EMPRESA, `admin.${HOST_EMPRESA}`, `x${HOST_PLATAFORMA_E2E}`]) {
          await request(app.getHttpServer())
            .get('/api/plataforma/sesion')
            .set('Host', host)
            .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
            .expect(404);
        }
      }
    });

    it('sin MFA completo el origen reservado no da operaciones administrativas', async function () {
      const { previa } = await sesionCompleta();
      const respuesta = await request(app.getHttpServer())
        .post('/api/plataforma/mfa/codigos-recuperacion')
        .set('Host', HOST_PLATAFORMA_E2E)
        .set('Origin', ORIGEN_PLATAFORMA_E2E)
        .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${previa}`)
        .expect(403);
      expect(respuesta.body).toMatchObject({ codigo: 'MFA_PENDIENTE' });
    });
  });

  describe('roles de base de datos', function () {
    async function privilegios(variable: string, tablas: string[]) {
      const cliente = new pg.Client({ connectionString: urlDe(variable) });
      await cliente.connect();
      try {
        const { rows } = await cliente.query<{ tabla: string; privilegios: string[] }>(
          `SELECT t AS "tabla",
                  ARRAY(SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
                        WHERE has_table_privilege(('public.' || quote_ident(t))::regclass, p)
                           OR (p IN ('SELECT','INSERT','UPDATE','REFERENCES') AND EXISTS (
                                SELECT 1 FROM pg_attribute a
                                WHERE a.attrelid = ('public.' || quote_ident(t))::regclass AND a.attnum > 0
                                  AND NOT a.attisdropped
                                  AND has_column_privilege(a.attrelid, a.attnum, p))))
                    AS "privilegios"
           FROM unnest($1::text[]) AS t ORDER BY 1`,
          [tablas],
        );
        return rows;
      } finally {
        await cliente.end();
      }
    }

    async function tablasPublicas(): Promise<string[]> {
      const { rows } = await poolPropietario().query<{ tabla: string }>(
        `SELECT c.relname AS "tabla" FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm') ORDER BY 1`,
      );
      return rows.map(function (fila) {
        return fila.tabla;
      });
    }

    it('las tablas de operadores son exactamente las de plataforma conocidas', async function () {
      const tablas = await tablasPublicas();
      expect(
        tablas.filter(function (tabla) {
          return /operador|webauthn|cambios_subdominio|invitaciones_dueno|eventos_estado_empresa|codigos_empresa|reenvios_aviso|rechazos_reenvio|plazos_proveedor|cierres_aviso|reanudaciones_cola|rechazos_accion|detecciones_acceso|^planes$|^suscripciones$|cobros_suscripcion|saldos_suscripcion|avisos_suscripcion|terminaciones_suscripcion|pruebas_correo_cobros|dominios_empresa/.test(
            tabla,
          );
        }),
      ).toEqual([...TABLAS_PLATAFORMA].sort());
    });

    it('el rol de la API no tiene ningún privilegio sobre las tablas de plataforma', async function () {
      const filas = await privilegios('DATABASE_URL', TABLAS_PLATAFORMA);
      expect(
        filas.filter(function (fila) {
          return fila.privilegios.length > 0;
        }),
      ).toEqual([]);
    });

    it('el rol de la API no ejecuta ninguna función de plataforma', async function () {
      const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL') });
      await cliente.connect();
      try {
        const plataforma = decodeURIComponent(new URL(urlDe('DATABASE_URL_PLATAFORMA')).username);
        const { rows } = await cliente.query<{ funcion: string }>(
          `SELECT p.oid::regprocedure::text AS "funcion" FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND has_function_privilege($1, p.oid, 'EXECUTE')
             AND has_function_privilege(current_user, p.oid, 'EXECUTE')
             AND p.prosecdef`,
          [plataforma],
        );
        expect(rows).toEqual([]);
      } finally {
        await cliente.end();
      }
    });

    it('el rol de plataforma no tiene privilegios sobre tablas de empresa y solo lee empresas y operadores', async function () {
      const tablas = await tablasPublicas();
      const filas = await privilegios('DATABASE_URL_PLATAFORMA', tablas);
      const conPrivilegios = filas.filter(function (fila) {
        return fila.privilegios.length > 0;
      });
      expect(conPrivilegios).toEqual(
        [...LECTURA_PLATAFORMA].sort().map(function (tabla) {
          return { tabla, privilegios: ['SELECT'] };
        }),
      );
    });

    it('el rol de plataforma no puede saltarse RLS ni es dueño de objetos', async function () {
      const plataforma = decodeURIComponent(new URL(urlDe('DATABASE_URL_PLATAFORMA')).username);
      const { rows } = await poolPropietario().query<{
        superusuario: boolean;
        saltaRls: boolean;
        objetos: number;
      }>(
        `SELECT r.rolsuper AS "superusuario", r.rolbypassrls AS "saltaRls",
                (SELECT count(*)::int FROM pg_class c WHERE c.relowner = r.oid) AS "objetos"
         FROM pg_roles r WHERE r.rolname = $1`,
        [plataforma],
      );
      expect(rows[0]).toEqual({ superusuario: false, saltaRls: false, objetos: 0 });
    });
  });

  describe('rutas de plataforma', function () {
    it('las rutas de plataforma son exactamente las revisadas', function () {
      expect(rutasDePlataforma(app)).toEqual([...RUTAS_PLATAFORMA].sort());
    });

    it('ninguna ruta de consulta de plataforma devuelve datos de negocio', async function () {
      const { completa } = await sesionCompleta();
      for (const ruta of RUTAS_PLATAFORMA.filter(function (texto) {
        return texto.startsWith('GET ') && !RUTAS_SOPORTE.includes(texto);
      })) {
        const respuesta = await request(app.getHttpServer())
          .get(ruta.slice(4).replace(':id', '1'))
          .set('Host', HOST_PLATAFORMA_E2E)
          .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${completa}`)
          .expect(200);
        const ajenas = [...clavesDe(respuesta.body)].filter(function (clave) {
          return !CAMPOS_PERMITIDOS.has(clave);
        });
        expect({ ruta, ajenas }).toEqual({ ruta, ajenas: [] });
        expect(JSON.stringify(respuesta.body)).not.toContain(PREFIJO_TELEFONO);
      }
    });
  });
});
