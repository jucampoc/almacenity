import 'dotenv/config';
import { AlertasService } from './../src/comun/alertas/alertas.service';
import { CapacidadCorreoService } from './../src/seguridad/capacidad-correo/capacidad-correo.service';
import type { DeteccionAccesosService } from './../src/seguridad/deteccion-accesos/deteccion-accesos.service';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import {
  AlmacenLimitesPostgresql,
  hashDeClave,
} from './../src/plataforma/limites/almacen-limites-postgresql';
import {
  DemasiadosIntentosCuenta,
  LimitesCuentasService,
  type IntentoCuenta,
} from './../src/seguridad/limites-cuentas/limites-cuentas.service';
import { claveDeCuentas } from './../src/seguridad/limites-cuentas/reglas-limites-cuentas';
import {
  CODIGO_MAXIMO_SESIONES,
  MENSAJE_MAXIMO_SESIONES,
} from './../src/seguridad/sesiones/mensajes-sesiones';
import {
  generarIdentificadorSesionCuenta,
  hashDeSesionCuenta,
} from './../src/seguridad/sesiones/reglas-sesiones';
import {
  MaximoSesionesAlcanzado,
  SesionesCuentaService,
} from './../src/seguridad/sesiones/sesiones-cuenta.service';
import { aceptarTextosE2e, borrarAceptacionesE2e } from './cuentas-e2e';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990132';
const CHEQUEO = '23514';
const RLS = '42501';
const COOKIE = '__Host-almacenity_sesion_';
const CABECERA = 'x-almacenity-empresa';

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

function configuracion(valores: Record<string, string>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code ?? (error as Error).message;
  }
}

async function errorDe(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return error;
  }
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

interface FilaSesion {
  id: number;
  cerradaEn: Date | null;
  motivo: string | null;
}

async function sesionesDe(usuarioId: number): Promise<FilaSesion[]> {
  const { rows } = await poolPropietario().query<FilaSesion>(
    `SELECT id, cerrada_en AS "cerradaEn", motivo_cierre::text AS "motivo"
     FROM sesiones_cuenta WHERE usuario_id = $1 ORDER BY id`,
    [usuarioId],
  );
  return rows;
}

async function versionDe(usuarioId: number): Promise<number> {
  const { rows } = await poolPropietario().query<{ version: number }>(
    'SELECT version_credencial AS "version" FROM usuarios WHERE id = $1',
    [usuarioId],
  );
  return rows[0].version;
}

async function comoApp<T>(
  empresaId: number,
  operacion: (cliente: pg.Client) => Promise<T>,
): Promise<T> {
  const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL') });
  await cliente.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [String(empresaId)]);
    const resultado = await operacion(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    await cliente.end();
  }
}

describe('Sesiones de cuentas en el servidor (e2e)', function () {
  let app: NestExpressApplication;
  let sesiones: SesionesCuentaService;
  let contrasenaHash: string;
  let empresaA: number;
  let empresaB: number;
  let codigoA: string;
  let codigoB: string;
  let telefonos = 0;
  const creadas: number[] = [];

  async function crearEmpresa(): Promise<{ id: number; codigo: string }> {
    const codigo = `sesiones-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number; codigo_empresa: string }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de sesiones', $1, $1, now()) RETURNING id, codigo_empresa`,
      [codigo],
    );
    creadas.push(rows[0].id);
    expect(rows[0].codigo_empresa).toBe(codigo);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(
    empresaId: number,
    rol: 'encargada' | 'empacador' | 'dueno' = 'encargada',
  ) {
    telefonos += 1;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta de sesiones e2e',
        telefono: `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`,
        ...(await asignacionDeRol(rol, empresaId)),
        contrasenaHash,
      },
    });
    await aceptarTextosE2e(usuario.id);
    return usuario.id;
  }

  async function abrir(empresaId: number, usuarioId: number, mfa = false) {
    const creada = await sesiones.crear({
      empresaId,
      usuarioId,
      mfa,
      agente:
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
    });
    if (!creada) {
      throw new Error('No se creó la sesión de prueba.');
    }
    return creada;
  }

  async function insertarAntigua(
    empresaId: number,
    usuarioId: number,
    antiguedad: string,
  ): Promise<string> {
    const identificador = generarIdentificadorSesionCuenta();
    await poolPropietario().query(
      `INSERT INTO sesiones_cuenta
         (empresa_id, usuario_id, identificador_hash, version_credencial, creada_en, ultima_actividad_en, vence_en)
       SELECT $1, $2, $3, u.version_credencial, now() - $4::interval, now() - $4::interval,
              now() - $4::interval + interval '12 hours'
       FROM usuarios u WHERE u.id = $2`,
      [empresaId, usuarioId, hashDeSesionCuenta(identificador), antiguedad],
    );
    return identificador;
  }

  function peticion(
    metodo: 'get' | 'post',
    ruta: string,
    codigo: string | null,
    cookies: string[],
    origen: string | null = ORIGEN_CENTRAL_E2E,
  ) {
    let solicitud = request(app.getHttpServer())[metodo](ruta).set('Host', HOST_CENTRAL_E2E);
    if (codigo) {
      solicitud = solicitud.set(CABECERA, codigo);
    }
    if (cookies.length > 0) {
      solicitud = solicitud.set('Cookie', cookies.join('; '));
    }
    if (origen) {
      solicitud = solicitud.set('Origin', origen);
    }
    return solicitud;
  }

  function cookie(codigo: string, identificador: string): string {
    return `${COOKIE}${codigo}=${identificador}`;
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    sesiones = app.get(SesionesCuentaService);
    contrasenaHash = await hash('clave-sesiones-e2e', 4);
    await poolPropietario().query(
      `DELETE FROM sesiones_cuenta WHERE usuario_id IN
         (SELECT id FROM usuarios WHERE telefono LIKE $1)`,
      [`${PREFIJO_TELEFONO}%`],
    );
    await borrarAceptacionesE2e(PREFIJO_TELEFONO);
    await clientePropietario().usuario.deleteMany({
      where: { telefono: { startsWith: PREFIJO_TELEFONO } },
    });
    ({ id: empresaA, codigo: codigoA } = await crearEmpresa());
    ({ id: empresaB, codigo: codigoB } = await crearEmpresa());
  });

  afterAll(async function () {
    await poolPropietario().query(
      `DELETE FROM sesiones_cuenta WHERE usuario_id IN
         (SELECT id FROM usuarios WHERE telefono LIKE $1)`,
      [`${PREFIJO_TELEFONO}%`],
    );
    await borrarAceptacionesE2e(PREFIJO_TELEFONO);
    await clientePropietario().usuario.deleteMany({
      where: { telefono: { startsWith: PREFIJO_TELEFONO } },
    });
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  describe('persistencia', function () {
    it('guarda solo el hash del identificador y metadatos mínimos, con 12 horas de vigencia', async function () {
      const usuario = await crearCuenta(empresaA);
      const creada = await abrir(empresaA, usuario);
      const { rows } = await poolPropietario().query<Record<string, unknown>>(
        `SELECT identificador_hash, descripcion, vence_en - creada_en AS "duracion",
                to_jsonb(s.*) AS "fila"
         FROM sesiones_cuenta s WHERE id = $1`,
        [creada.id],
      );
      expect(rows[0].identificador_hash).toBe(hashDeSesionCuenta(creada.identificador));
      expect(rows[0].descripcion).toBe('Chrome en Android');
      expect(rows[0].duracion).toEqual({ hours: 12 });
      expect(JSON.stringify(rows[0].fila)).not.toContain(creada.identificador);
      const { rows: columnas } = await poolPropietario().query<{ nombre: string }>(
        `SELECT column_name AS "nombre" FROM information_schema.columns
         WHERE table_name = 'sesiones_cuenta' ORDER BY ordinal_position`,
      );
      expect(
        columnas.map(function (columna) {
          return columna.nombre;
        }),
      ).toEqual([
        'id',
        'empresa_id',
        'usuario_id',
        'identificador_hash',
        'version_credencial',
        'descripcion',
        'creada_en',
        'ultima_actividad_en',
        'vence_en',
        'cerrada_en',
        'motivo_cierre',
        'actualizado_en',
        'mfa_verificado_en',
      ]);
    });

    it('la base rechaza vigencias distintas de 12 horas, sesiones cerradas al nacer y cambios de columnas fijas', async function () {
      const usuario = await crearCuenta(empresaA);
      const base = `INSERT INTO sesiones_cuenta
        (empresa_id, usuario_id, identificador_hash, version_credencial, vence_en, cerrada_en, motivo_cierre)
        VALUES ($1, $2, $3, 1, now() + $4::interval, $5, $6)`;
      expect(
        await codigoDeError(
          poolPropietario().query(base, [
            empresaA,
            usuario,
            hashDeSesionCuenta(generarIdentificadorSesionCuenta()),
            '13 hours',
            null,
            null,
          ]),
        ),
      ).toBe(CHEQUEO);
      expect(
        await codigoDeError(
          poolPropietario().query(base, [
            empresaA,
            usuario,
            hashDeSesionCuenta(generarIdentificadorSesionCuenta()),
            '12 hours',
            new Date(),
            'cierre',
          ]),
        ),
      ).toBe(CHEQUEO);
      const creada = await abrir(empresaA, usuario);
      for (const cambio of [
        "vence_en = vence_en + interval '1 hour'",
        `usuario_id = ${await crearCuenta(empresaA)}`,
        "identificador_hash = repeat('b', 64)",
        "ultima_actividad_en = ultima_actividad_en - interval '1 minute'",
      ]) {
        expect(
          await codigoDeError(
            poolPropietario().query(`UPDATE sesiones_cuenta SET ${cambio} WHERE id = $1`, [
              creada.id,
            ]),
          ),
        ).toBe(CHEQUEO);
      }
      await poolPropietario().query(
        "UPDATE sesiones_cuenta SET cerrada_en = now(), motivo_cierre = 'cierre' WHERE id = $1",
        [creada.id],
      );
      expect(
        await codigoDeError(
          poolPropietario().query(
            'UPDATE sesiones_cuenta SET cerrada_en = NULL, motivo_cierre = NULL WHERE id = $1',
            [creada.id],
          ),
        ),
      ).toBe(CHEQUEO);
    });

    it('RLS: la api no ve ni crea sesiones de otra empresa', async function () {
      const usuario = await crearCuenta(empresaA);
      const creada = await abrir(empresaA, usuario);
      const vistas = await comoApp(empresaB, async function (cliente) {
        const { rows } = await cliente.query('SELECT id FROM sesiones_cuenta WHERE id = $1', [
          creada.id,
        ]);
        return rows.length;
      });
      expect(vistas).toBe(0);
      expect(
        await codigoDeError(
          comoApp(empresaB, function (cliente) {
            return cliente.query(
              `INSERT INTO sesiones_cuenta (empresa_id, usuario_id, identificador_hash, version_credencial, vence_en)
               VALUES ($1, $2, $3, 1, now() + interval '12 hours')`,
              [empresaA, usuario, hashDeSesionCuenta(generarIdentificadorSesionCuenta())],
            );
          }),
        ),
      ).toBe(RLS);
    });
  });

  describe('vencimiento', function () {
    it('vence a las 12 horas aunque haya actividad', async function () {
      const usuario = await crearCuenta(empresaA);
      const vencida = await insertarAntigua(empresaA, usuario, '12 hours 1 second');
      expect(await sesiones.validar(empresaA, vencida)).toBeNull();
    });

    it('vence tras 60 minutos sin actividad y la actividad la renueva', async function () {
      const usuario = await crearCuenta(empresaA);
      const inactiva = await insertarAntigua(empresaA, usuario, '61 minutes');
      expect(await sesiones.validar(empresaA, inactiva)).toBeNull();
      const activa = await insertarAntigua(empresaA, usuario, '59 minutes');
      const validada = await sesiones.validar(empresaA, activa);
      expect(validada).toMatchObject({ usuarioId: usuario });
      const { rows } = await poolPropietario().query<{ minutos: number }>(
        `SELECT extract(epoch FROM now() - ultima_actividad_en) / 60 AS "minutos"
         FROM sesiones_cuenta WHERE id = $1`,
        [validada!.id],
      );
      expect(Number(rows[0].minutos)).toBeLessThan(1);
    });

    it('las sesiones vencidas no cuentan para el máximo', async function () {
      const usuario = await crearCuenta(empresaA);
      await insertarAntigua(empresaA, usuario, '61 minutes');
      await insertarAntigua(empresaA, usuario, '12 hours 1 second');
      for (let i = 0; i < 5; i += 1) {
        await abrir(empresaA, usuario);
      }
      expect(await errorDe(abrir(empresaA, usuario))).toBeInstanceOf(MaximoSesionesAlcanzado);
    });
  });

  describe('máximo de cinco sesiones', function () {
    it('rechaza la sexta sin cerrar ninguna anterior', async function () {
      const usuario = await crearCuenta(empresaA);
      const abiertas = [];
      for (let i = 0; i < 5; i += 1) {
        abiertas.push(await abrir(empresaA, usuario));
      }
      const error = (await errorDe(abrir(empresaA, usuario))) as MaximoSesionesAlcanzado;
      expect(error).toBeInstanceOf(MaximoSesionesAlcanzado);
      expect(error.getResponse()).toMatchObject({
        message: MENSAJE_MAXIMO_SESIONES,
        codigo: CODIGO_MAXIMO_SESIONES,
      });
      expect(await sesionesDe(usuario)).toHaveLength(5);
      for (const abierta of abiertas) {
        expect(await sesiones.validar(empresaA, abierta.identificador)).not.toBeNull();
      }
    });

    it('con altas concurrentes solo se crean cinco', async function () {
      const usuario = await crearCuenta(empresaA);
      const resultados = await Promise.allSettled(
        Array.from({ length: 9 }, function () {
          return abrir(empresaA, usuario);
        }),
      );
      const creadas = resultados.filter(function (resultado) {
        return resultado.status === 'fulfilled';
      });
      const rechazadas = resultados.filter(function (resultado) {
        return (
          resultado.status === 'rejected' && resultado.reason instanceof MaximoSesionesAlcanzado
        );
      });
      expect(creadas).toHaveLength(5);
      expect(rechazadas).toHaveLength(4);
      expect(await sesionesDe(usuario)).toHaveLength(5);
    });

    it('la base también rechaza la sexta insertada directamente', async function () {
      const usuario = await crearCuenta(empresaA);
      for (let i = 0; i < 5; i += 1) {
        await abrir(empresaA, usuario);
      }
      const error = await errorDe(
        poolPropietario().query(
          `INSERT INTO sesiones_cuenta (empresa_id, usuario_id, identificador_hash, version_credencial, vence_en)
           VALUES ($1, $2, $3, 1, now() + interval '12 hours')`,
          [empresaA, usuario, hashDeSesionCuenta(generarIdentificadorSesionCuenta())],
        ),
      );
      expect((error as DatabaseError).code).toBe(CHEQUEO);
      expect((error as DatabaseError).message).toBe('sesiones_cuenta_maximo');
    });

    it('cerrar una sesión libera un lugar', async function () {
      const usuario = await crearCuenta(empresaA);
      const primera = await abrir(empresaA, usuario);
      for (let i = 0; i < 4; i += 1) {
        await abrir(empresaA, usuario);
      }
      await peticion('post', `/api/seguridad/sesiones/${primera.id}/cerrar`, codigoA, [
        cookie(codigoA, primera.identificador),
      ]).expect(204);
      await abrir(empresaA, usuario);
    });

    it('el máximo es por cuenta: otra cuenta de la misma empresa abre las suyas', async function () {
      const usuario = await crearCuenta(empresaA);
      const otra = await crearCuenta(empresaA);
      for (let i = 0; i < 5; i += 1) {
        await abrir(empresaA, usuario);
      }
      await abrir(empresaA, otra);
    });
  });

  describe('revocación', function () {
    it('cambiar la contraseña por la api revoca todas las sesiones de la cuenta, y solo las suyas', async function () {
      const usuario = await crearCuenta(empresaA);
      const otra = await crearCuenta(empresaA);
      const a = await abrir(empresaA, usuario);
      const b = await abrir(empresaA, usuario);
      const ajena = await abrir(empresaA, otra);
      await comoApp(empresaA, function (cliente) {
        return cliente.query("UPDATE usuarios SET contrasena_hash = 'otra' WHERE id = $1", [
          usuario,
        ]);
      });
      expect(await sesiones.validar(empresaA, a.identificador)).toBeNull();
      expect(await sesiones.validar(empresaA, b.identificador)).toBeNull();
      expect(await sesiones.validar(empresaA, ajena.identificador)).not.toBeNull();
      expect(
        (await sesionesDe(usuario)).map(function (fila) {
          return fila.motivo;
        }),
      ).toEqual(['revocacion', 'revocacion']);
    });

    it.each([
      ['cambiar el correo', "correo = 'nuevo.sesiones@prueba.co'"],
      ['desactivar la cuenta', 'activo = false'],
    ])('%s revoca las sesiones', async function (_caso, cambio) {
      const usuario = await crearCuenta(empresaA);
      const abierta = await abrir(empresaA, usuario);
      const version = await versionDe(usuario);
      await poolPropietario().query(`UPDATE usuarios SET ${cambio} WHERE id = $1`, [usuario]);
      expect(await versionDe(usuario)).toBe(version + 1);
      expect(await sesiones.validar(empresaA, abierta.identificador)).toBeNull();
      expect((await sesionesDe(usuario))[0].motivo).toBe('revocacion');
    });

    it('reactivar la cuenta no revive las sesiones revocadas', async function () {
      const usuario = await crearCuenta(empresaA);
      const abierta = await abrir(empresaA, usuario);
      await poolPropietario().query('UPDATE usuarios SET activo = false WHERE id = $1', [usuario]);
      await poolPropietario().query('UPDATE usuarios SET activo = true WHERE id = $1', [usuario]);
      expect(await sesiones.validar(empresaA, abierta.identificador)).toBeNull();
      await abrir(empresaA, usuario);
    });

    it('cambiar el rol de la membresía revoca las sesiones', async function () {
      const usuario = await crearCuenta(empresaA);
      const abierta = await abrir(empresaA, usuario);
      const { rolId } = await asignacionDeRol('empacador', empresaA);
      await comoApp(empresaA, function (cliente) {
        return cliente.query('UPDATE usuarios SET rol_id = $2 WHERE id = $1', [usuario, rolId]);
      });
      expect(await sesiones.validar(empresaA, abierta.identificador)).toBeNull();
    });

    it('cambiar datos que no son credenciales ni membresía conserva las sesiones', async function () {
      const usuario = await crearCuenta(empresaA);
      const abierta = await abrir(empresaA, usuario);
      const version = await versionDe(usuario);
      await poolPropietario().query(
        "UPDATE usuarios SET nombre = 'Otro nombre', telefono = telefono WHERE id = $1",
        [usuario],
      );
      await poolPropietario().query(
        'UPDATE usuarios SET version_credencial = version_credencial - 1 WHERE id = $1',
        [usuario],
      );
      expect(await versionDe(usuario)).toBe(version);
      expect(await sesiones.validar(empresaA, abierta.identificador)).not.toBeNull();
    });

    it('el servidor revoca todas las sesiones de una cuenta', async function () {
      const usuario = await crearCuenta(empresaA);
      const a = await abrir(empresaA, usuario);
      const b = await abrir(empresaA, usuario);
      expect(await sesiones.revocarCuenta(empresaA, usuario)).toBe(true);
      expect(await sesiones.validar(empresaA, a.identificador)).toBeNull();
      expect(await sesiones.validar(empresaA, b.identificador)).toBeNull();
      expect(await sesiones.revocarCuenta(empresaB, usuario)).toBe(false);
    });
  });

  describe('rutas de sesiones propias', function () {
    it('lista solo las sesiones abiertas de la cuenta, marca la actual y no expone identificadores', async function () {
      const usuario = await crearCuenta(empresaA);
      const otra = await crearCuenta(empresaA);
      const actual = await abrir(empresaA, usuario);
      const segunda = await abrir(empresaA, usuario);
      await abrir(empresaA, otra);
      await insertarAntigua(empresaA, usuario, '61 minutes');
      const respuesta = await peticion('get', '/api/seguridad/sesiones', codigoA, [
        cookie(codigoA, actual.identificador),
      ]).expect(200);
      const lista = respuesta.body as { id: number; actual: boolean; descripcion: string }[];
      expect(
        lista
          .map(function (sesion) {
            return [sesion.id, sesion.actual];
          })
          .sort(),
      ).toEqual(
        [
          [actual.id, true],
          [segunda.id, false],
        ].sort(),
      );
      expect(lista[0].descripcion).toBe('Chrome en Android');
      expect(JSON.stringify(respuesta.body)).not.toContain(actual.identificador);
      expect(JSON.stringify(respuesta.body)).not.toContain(
        hashDeSesionCuenta(actual.identificador),
      );
    });

    it('fuera del origen central la ruta no existe y el token heredado no sirve', async function () {
      const usuario = await crearCuenta(empresaA);
      const actual = await abrir(empresaA, usuario);
      await request(app.getHttpServer())
        .get('/api/seguridad/sesiones')
        .set('Host', hostDeEmpresa('principal'))
        .set(CABECERA, codigoA)
        .set('Cookie', cookie(codigoA, actual.identificador))
        .expect(404);
      await peticion('get', '/api/seguridad/sesiones', codigoA, [])
        .set('Authorization', 'Bearer token.heredado.x')
        .expect(401);
    });

    it('las escrituras exigen el origen central', async function () {
      const usuario = await crearCuenta(empresaA);
      const actual = await abrir(empresaA, usuario);
      await peticion(
        'post',
        '/api/seguridad/sesiones/cerrar-otras',
        codigoA,
        [cookie(codigoA, actual.identificador)],
        null,
      ).expect(403);
      await peticion(
        'post',
        '/api/seguridad/sesiones/cerrar-otras',
        codigoA,
        [cookie(codigoA, actual.identificador)],
        'https://otro.prueba',
      ).expect(403);
    });

    it('cerrar las otras conserva la actual', async function () {
      const usuario = await crearCuenta(empresaA);
      const actual = await abrir(empresaA, usuario);
      const otra = await abrir(empresaA, usuario);
      const respuesta = await peticion('post', '/api/seguridad/sesiones/cerrar-otras', codigoA, [
        cookie(codigoA, actual.identificador),
      ]).expect(200);
      expect(respuesta.body).toEqual({ cerradas: 1 });
      expect(await sesiones.validar(empresaA, otra.identificador)).toBeNull();
      expect(await sesiones.validar(empresaA, actual.identificador)).not.toBeNull();
    });

    it('cerrar la actual borra la cookie y la sesión deja de valer', async function () {
      const usuario = await crearCuenta(empresaA);
      const actual = await abrir(empresaA, usuario);
      const respuesta = await peticion('post', '/api/seguridad/sesiones/cerrar-actual', codigoA, [
        cookie(codigoA, actual.identificador),
      ]).expect(204);
      expect(respuesta.headers['set-cookie']).toEqual([
        `${COOKIE}${codigoA}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`,
      ]);
      await peticion('get', '/api/seguridad/sesiones', codigoA, [
        cookie(codigoA, actual.identificador),
      ]).expect(401);
      expect((await sesionesDe(usuario))[0].motivo).toBe('cierre');
    });

    it('no cierra sesiones de otra cuenta', async function () {
      const usuario = await crearCuenta(empresaA);
      const otra = await crearCuenta(empresaA);
      const actual = await abrir(empresaA, usuario);
      const ajena = await abrir(empresaA, otra);
      await peticion('post', `/api/seguridad/sesiones/${ajena.id}/cerrar`, codigoA, [
        cookie(codigoA, actual.identificador),
      ]).expect(404);
      expect(await sesiones.validar(empresaA, ajena.identificador)).not.toBeNull();
    });
  });

  describe('estado operativo de la empresa', function () {
    it('con la empresa suspendida el Administrador solo lee y los demás reciben 403', async function () {
      const { id, codigo } = await crearEmpresa();
      const administrador = await crearCuenta(id, 'dueno');
      const empleado = await crearCuenta(id);
      const sinMfa = await abrir(id, administrador);
      const deAdministrador = await abrir(id, administrador, true);
      const deEmpleado = await abrir(id, empleado);
      await peticion('get', '/api/seguridad/sesiones', codigo, [
        cookie(codigo, sinMfa.identificador),
      ]).expect(401);
      await poolPropietario().query(
        `UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 1
         WHERE id = $1`,
        [id],
      );
      try {
        await peticion('get', '/api/seguridad/sesiones', codigo, [
          cookie(codigo, deAdministrador.identificador),
        ]).expect(200);
        const escritura = await peticion('post', '/api/seguridad/sesiones/cerrar-otras', codigo, [
          cookie(codigo, deAdministrador.identificador),
        ]).expect(403);
        expect(escritura.body).toMatchObject({ codigo: 'EMPRESA_SUSPENDIDA' });
        await peticion('get', '/api/seguridad/sesiones', codigo, [
          cookie(codigo, deEmpleado.identificador),
        ]).expect(403);
      } finally {
        await poolPropietario().query(
          `UPDATE empresas SET estado_operativo = 'activa', version_estado = version_estado + 1
           WHERE id = $1`,
          [id],
        );
      }
    });
  });

  describe('varias empresas en el mismo navegador', function () {
    it('cada pestaña elige su cookie con el código de empresa y cada sesión ve solo su cuenta', async function () {
      const enA = await crearCuenta(empresaA);
      const enB = await crearCuenta(empresaB);
      const sesionA = await abrir(empresaA, enA);
      const sesionB = await abrir(empresaB, enB);
      const cookies = [
        cookie(codigoA, sesionA.identificador),
        cookie(codigoB, sesionB.identificador),
      ];
      const listaA = await peticion('get', '/api/seguridad/sesiones', codigoA, cookies).expect(200);
      const listaB = await peticion('get', '/api/seguridad/sesiones', codigoB, cookies).expect(200);
      expect(
        (listaA.body as { id: number }[]).map(function (sesion) {
          return sesion.id;
        }),
      ).toEqual([sesionA.id]);
      expect(
        (listaB.body as { id: number }[]).map(function (sesion) {
          return sesion.id;
        }),
      ).toEqual([sesionB.id]);
      await peticion('post', '/api/seguridad/sesiones/cerrar-actual', codigoB, cookies).expect(204);
      await peticion('get', '/api/seguridad/sesiones', codigoA, cookies).expect(200);
    });

    it('el código de empresa no autoriza: la sesión de una empresa no vale en otra', async function () {
      const enA = await crearCuenta(empresaA);
      const sesionA = await abrir(empresaA, enA);
      await peticion('get', '/api/seguridad/sesiones', codigoB, [
        cookie(codigoB, sesionA.identificador),
      ]).expect(401);
      expect(await sesiones.validar(empresaB, sesionA.identificador)).toBeNull();
      await peticion('get', '/api/seguridad/sesiones', 'no-existe-esta', [
        cookie('no-existe-esta', sesionA.identificador),
      ]).expect(401);
      await peticion('post', `/api/seguridad/sesiones/${sesionA.id}/cerrar`, codigoA, [
        cookie(codigoA, sesionA.identificador),
      ])
        .query({ empresaId: empresaB })
        .send({ empresaId: empresaB })
        .expect(204);
    });
  });
});

describe('Límites de intentos de cuentas en PostgreSQL (e2e)', function () {
  const conexiones: ConexionPlataformaService[] = [];
  let plataforma: pg.Pool;
  let primera: LimitesCuentasService;
  let segunda: LimitesCuentasService;
  const prefijo = `e2e-${sufijo()}`;
  const UMBRALES = {
    LIMITES_CUENTAS_INICIO_SESION_POR_IP: '40',
  };

  function instancia(): LimitesCuentasService {
    const conexion = new ConexionPlataformaService(
      configuracion({ DATABASE_URL_PLATAFORMA: urlDe('DATABASE_URL_PLATAFORMA') }),
    );
    conexiones.push(conexion);
    const almacen = new AlmacenLimitesPostgresql(conexion);
    return new LimitesCuentasService(
      almacen,
      configuracion(UMBRALES),
      new CapacidadCorreoService(almacen, new AlertasService(), configuracion(UMBRALES)),
      { observar: jest.fn() } as unknown as DeteccionAccesosService,
    );
  }

  function intento(cambios: Partial<IntentoCuenta> = {}): IntentoCuenta {
    return {
      operacion: 'inicio_sesion',
      ip: `${prefijo}-ip`,
      empresa: `${prefijo}-empresa`,
      correo: `${prefijo}@prueba.co`,
      ...cambios,
    };
  }

  async function fallosDe(clave: string): Promise<number | null> {
    const { rows } = await poolPropietario().query<{ fallos: number }>(
      'SELECT fallos FROM limites_plataforma WHERE clave_hash = $1',
      [hashDeClave(clave)],
    );
    return rows[0]?.fallos ?? null;
  }

  beforeAll(function () {
    primera = instancia();
    segunda = instancia();
    plataforma = new pg.Pool({ connectionString: urlDe('DATABASE_URL_PLATAFORMA'), max: 4 });
  });

  afterAll(async function () {
    await Promise.all([
      plataforma.end(),
      ...conexiones.map(function (conexion) {
        return conexion.onModuleDestroy();
      }),
    ]);
  });

  it('dos instancias comparten contadores atómicos sin perder incrementos', async function () {
    const datos = intento({ empresa: `${prefijo}-910001` });
    await Promise.all(
      Array.from({ length: 12 }, function (_valor, indice) {
        return (indice % 2 === 0 ? primera : segunda).registrarFallo(datos);
      }),
    );
    expect(await fallosDe(claveDeCuentas('inicio_sesion', 'ip', datos.ip))).toBe(12);
    expect(
      await fallosDe(claveDeCuentas('inicio_sesion', 'operacion', `${prefijo}-910001`)),
    ).toBeNull();
    expect(
      await fallosDe(
        claveDeCuentas('inicio_sesion', 'cuenta', `${prefijo}-910001:${datos.correo}`),
      ),
    ).toBe(12);
    expect(await errorDe(primera.exigir(datos))).toBeInstanceOf(DemasiadosIntentosCuenta);
    expect(await errorDe(segunda.exigir(datos))).toBeInstanceOf(DemasiadosIntentosCuenta);
  });

  it('el quinto fallo de una cuenta la bloquea en todas las instancias, sin afectar otras cuentas de la misma IP', async function () {
    const datos = intento({ empresa: `${prefijo}-910002`, ip: `${prefijo}-ip2` });
    for (let i = 0; i < 5; i += 1) {
      await (i % 2 === 0 ? primera : segunda).registrarFallo(datos);
    }
    expect(await errorDe(segunda.exigir(datos))).toBeInstanceOf(DemasiadosIntentosCuenta);
    await primera.exigir({ ...datos, correo: `otra.${prefijo}@prueba.co` });
  });

  it('la purga no borra ventanas vigentes ni pierde incrementos concurrentes', async function () {
    const vencida = `${prefijo}:carrera`;
    const vigente = `${prefijo}:vigente`;
    await poolPropietario().query(
      `INSERT INTO limites_plataforma (clave_hash, fallos, inicio, ultimo, vence_en)
       VALUES ($1, 7, now() - interval '2 hours', now() - interval '2 hours', now() - interval '1 hour'),
              ($2, 3, now(), now(), now() + interval '15 minutes')`,
      [hashDeClave(vencida), hashDeClave(vigente)],
    );
    const almacen = new AlmacenLimitesPostgresql(conexiones[0]);
    await Promise.all([
      ...Array.from({ length: 10 }, function () {
        return almacen.registrarFallos([vencida], 15 * 60_000);
      }),
      ...Array.from({ length: 4 }, function () {
        return plataforma.query('SELECT public.purgar_limites_plataforma(100)');
      }),
    ]);
    await plataforma.query('SELECT public.purgar_limites_plataforma(100)');
    expect(await fallosDe(vencida)).toBe(10);
    expect(await fallosDe(vigente)).toBe(3);
  });

  afterAll(async function () {
    await poolPropietario().query(
      'DELETE FROM limites_plataforma WHERE clave_hash = ANY($1::text[])',
      [
        [
          `${prefijo}:carrera`,
          `${prefijo}:vigente`,
          claveDeCuentas('inicio_sesion', 'ip', `${prefijo}-ip`),
          claveDeCuentas('inicio_sesion', 'ip', `${prefijo}-ip2`),
          claveDeCuentas('inicio_sesion', 'operacion', `${prefijo}-910001`),
          claveDeCuentas('inicio_sesion', 'operacion', `${prefijo}-910002`),
          claveDeCuentas('inicio_sesion', 'cuenta', `${prefijo}-910001:${prefijo}@prueba.co`),
          claveDeCuentas('inicio_sesion', 'cuenta', `${prefijo}-910002:${prefijo}@prueba.co`),
        ].map(hashDeClave),
      ],
    );
  });
});
