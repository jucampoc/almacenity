import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import pg, { type DatabaseError, type PoolClient } from 'pg';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { MENSAJE_SUSCRIPCION_AJENA } from './../src/comun/push/mensajes-push';
import { PrismaService } from './../src/prisma/prisma.service';
import {
  CONTRASENA_EMPRESA_B,
  HOST_EMPRESA_B,
  PREFIJO_TELEFONO_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { hostDeEmpresa, hostDeToken } from './dominio-e2e';
import {
  asignacionDeRol,
  borrarHistorialPermisosDePrueba,
  clientePropietario,
} from './propietario';
import { cambiarUsuarioComoDesarrollador } from './acceso-desarrollador';

const VIOLA_POLITICA = '42501';
const TABLAS = ['suscripciones_push', 'usuario_permisos_historial', 'usuarios'] as const;
const TABLAS_ROLES = ['rol_permisos', 'roles', 'roles_historial'];
const EXPRESION =
  "(empresa_id = (NULLIF(current_setting('app.empresa_id'::text, true), ''::text))::integer)";
const PREFIJO_TELEFONO = '3990072';
const CONTRASENA = 'clave-rls-usuarios';
const HOST_A = hostDeEmpresa('principal');
const P256DH = 'B'.repeat(87);
const AUTH = 'a'.repeat(22);
const MENSAJE_HISTORIAL_INMUTABLE = 'usuario_permisos_historial_inmutable';

type Tabla = (typeof TABLAS)[number];

interface Filas {
  usuarios: number;
  usuario_permisos_historial: number;
  suscripciones_push: number;
}

describe('Row Level Security en las tablas de relación con usuarios (e2e)', function () {
  let app: NestExpressApplication;
  let poolApp: pg.Pool;
  let semilla: SemillaEmpresaB;
  let filasA: Filas;
  let filasB: Filas;
  let usuarioA: number;
  let desarrolladoresA: number[];
  let desarrolladorB: number;
  let usuarioRolA: number;
  const conteosA = {} as Record<Tabla, number>;

  function telefono(sufijo: string): string {
    return `${PREFIJO_TELEFONO}${sufijo}`;
  }

  async function crearUsuario(
    empresaId: number,
    numero: string,
    rol: 'empacador' | 'desarrollador',
  ): Promise<number> {
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: `RLS usuarios ${numero}`,
        telefono: numero,
        contrasenaHash: await hash(CONTRASENA, 4),
        ...(await asignacionDeRol(rol, empresaId)),
      },
    });
    return usuario.id;
  }

  async function limpiar(): Promise<void> {
    const prisma = clientePropietario();
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await borrarHistorialPermisosDePrueba({
      OR: [{ usuario }, { realizadoPor: usuario }],
    });
    await prisma.suscripcionPush.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  async function enTransaccionApp<T>(
    empresaId: number | null,
    operacion: (cliente: PoolClient) => Promise<T>,
  ): Promise<T> {
    const cliente = await poolApp.connect();
    try {
      await cliente.query('BEGIN');
      if (empresaId !== null) {
        await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [String(empresaId)]);
      }
      return await operacion(cliente);
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }
  }

  async function errorDe(cliente: PoolClient, sql: string, valores: unknown[] = []) {
    await cliente.query('SAVEPOINT intento');
    try {
      await cliente.query(sql, valores);
    } catch (error) {
      await cliente.query('ROLLBACK TO SAVEPOINT intento');
      return error as DatabaseError;
    }
    await cliente.query('RELEASE SAVEPOINT intento');
    return null;
  }

  async function contar(
    cliente: PoolClient,
    tabla: string,
    condicion = 'true',
    valores: unknown[] = [],
  ): Promise<number> {
    const { rows } = await cliente.query<{ n: number }>(
      `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE ${condicion}`,
      valores,
    );
    return rows[0].n;
  }

  function filaNueva(tabla: Tabla, empresaId: number): { sql: string; valores: unknown[] } {
    if (tabla === 'usuarios') {
      return {
        sql: `INSERT INTO "usuarios" ("empresa_id", "nombre", "telefono", "contrasena_hash", "clase", "rol_id", "actualizado_en")
              VALUES ($1, 'RLS cruzado', $2, 'hash', 'empleado', $3, now())`,
        valores: [empresaId, telefono('90'), usuarioRolA],
      };
    }
    if (tabla === 'suscripciones_push') {
      return {
        sql: `INSERT INTO "suscripciones_push" ("empresa_id", "usuario_id", "endpoint", "p256dh", "auth", "actualizado_en")
              VALUES ($1, $2, $3, $4, $5, now())`,
        valores: [
          empresaId,
          usuarioA,
          `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
          P256DH,
          AUTH,
        ],
      };
    }
    return {
      sql: `INSERT INTO "usuario_permisos_historial" ("empresa_id", "usuario_id", "permiso", "accion", "realizado_por", "actualizado_en")
            VALUES ($1, $2, 'alertas.ver', 'conceder', $2, now())`,
      valores: [empresaId, usuarioA],
    };
  }

  async function entrar(numero: string, contrasena: string, host: string): Promise<string> {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', host)
      .send({ telefono: numero, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'put' | 'patch', ruta: string, host?: string) {
    const peticion = request(app.getHttpServer())
      [metodo](`/api${ruta}`)
      .set('Authorization', `Bearer ${token}`);
    return peticion.set('Host', host ?? hostDeToken(token));
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    poolApp = app.get(PrismaService).pool;
    const prisma = clientePropietario();
    await limpiar();
    semilla = await sembrarEmpresaB(prisma);

    usuarioA = await crearUsuario(EMPRESA_INICIAL_ID, telefono('01'), 'empacador');
    usuarioRolA = (await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioA } }))
      .rolId as number;
    const suscripcionA = await prisma.suscripcionPush.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        usuarioId: usuarioA,
        endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
        p256dh: P256DH,
        auth: AUTH,
      },
    });
    const historialA = await prisma.usuarioPermisoHistorial.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        usuarioId: usuarioA,
        permiso: 'alertas.ver',
        accion: 'conceder',
        realizadoPorId: usuarioA,
      },
    });
    filasA = {
      usuarios: usuarioA,
      suscripciones_push: suscripcionA.id,
      usuario_permisos_historial: historialA.id,
    };
    filasB = {
      usuarios: semilla.usuarios.encargada.id,
      suscripciones_push: (
        await prisma.suscripcionPush.findFirstOrThrow({ where: { empresaId: semilla.empresaId } })
      ).id,
      usuario_permisos_historial: (
        await prisma.usuarioPermisoHistorial.findFirstOrThrow({
          where: { empresaId: semilla.empresaId },
        })
      ).id,
    };
    desarrolladoresA = [
      await crearUsuario(EMPRESA_INICIAL_ID, telefono('02'), 'desarrollador'),
      await crearUsuario(EMPRESA_INICIAL_ID, telefono('03'), 'desarrollador'),
    ];
    desarrolladorB = await crearUsuario(
      semilla.empresaId,
      `${PREFIJO_TELEFONO_B}92`,
      'desarrollador',
    );
    for (const tabla of TABLAS) {
      const [fila] = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE empresa_id = $1`,
        EMPRESA_INICIAL_ID,
      );
      conteosA[tabla] = fila.n;
    }
  });

  afterAll(async function () {
    await limpiar();
    await limpiarEmpresaB(clientePropietario());
    await app.close();
  });

  describe('estado de la base', function () {
    it('las 3 tablas tienen RLS activo y forzado con su política, y las de roles conservan las suyas', async function () {
      const prisma = clientePropietario();
      const estado = await prisma.$queryRawUnsafe<
        { tabla: string; activo: boolean; forzado: boolean }[]
      >(
        `SELECT relname AS "tabla", relrowsecurity AS "activo", relforcerowsecurity AS "forzado"
         FROM pg_class WHERE relname = ANY ($1::text[]) ORDER BY relname COLLATE "C"`,
        [...TABLAS, ...TABLAS_ROLES],
      );
      const politicas = await prisma.$queryRawUnsafe<
        {
          tabla: string;
          nombre: string;
          comando: string;
          roles: string[];
          usando: string;
          chequeo: string;
        }[]
      >(
        `SELECT tablename AS "tabla", policyname AS "nombre", cmd AS "comando", roles::text[] AS "roles",
                qual AS "usando", with_check AS "chequeo"
         FROM pg_policies WHERE schemaname = 'public' AND tablename = ANY ($1::text[])
         ORDER BY tablename COLLATE "C"`,
        [...TABLAS, ...TABLAS_ROLES],
      );

      expect(estado).toEqual(
        [...TABLAS, ...TABLAS_ROLES].sort().map(function (tabla) {
          return { tabla, activo: true, forzado: true };
        }),
      );
      expect(politicas).toEqual(
        [...TABLAS, ...TABLAS_ROLES].sort().map(function (tabla) {
          return {
            tabla,
            nombre: `${tabla}_empresa`,
            comando: 'ALL',
            roles: ['public'],
            usando: EXPRESION,
            chequeo: EXPRESION,
          };
        }),
      );
    });

    it('el rol de la api no salta RLS, no es dueño de las tablas y solo él ejecuta el conteo de desarrolladores', async function () {
      const cliente = await poolApp.connect();
      try {
        const { rows: rol } = await cliente.query<{
          nombre: string;
          salta: boolean;
          superusuario: boolean;
        }>(
          `SELECT rolname AS "nombre", rolbypassrls AS "salta", rolsuper AS "superusuario"
           FROM pg_roles WHERE rolname = current_user`,
        );
        const { rows: propias } = await cliente.query<{ n: number }>(
          `SELECT count(*)::int AS "n" FROM pg_tables
           WHERE schemaname = 'public' AND tableowner = current_user`,
        );
        const { rows: funcion } = await cliente.query<{
          definidor: boolean;
          app: boolean;
          publico: boolean;
        }>(
          `SELECT p.prosecdef AS "definidor",
                  has_function_privilege(current_user, p.oid, 'EXECUTE') AS "app",
                  coalesce(p.proacl::text LIKE '%{=X%' OR p.proacl::text LIKE '%,=X%', false) AS "publico"
           FROM pg_proc p WHERE p.proname = 'contar_desarrolladores_activos'`,
        );

        expect(rol[0]).toMatchObject({ salta: false, superusuario: false });
        expect(propias[0].n).toBe(0);
        expect(funcion).toEqual([{ definidor: true, app: true, publico: false }]);
      } finally {
        cliente.release();
      }
    });

    it('el trigger de solo lectura del historial sigue activo', async function () {
      const disparadores = await clientePropietario().$queryRawUnsafe<
        { nombre: string; habilitado: string }[]
      >(
        `SELECT tgname AS "nombre", tgenabled::text AS "habilitado" FROM pg_trigger
         WHERE tgrelid = 'usuario_permisos_historial'::regclass AND NOT tgisinternal
         ORDER BY tgname`,
      );

      expect(disparadores).toEqual([
        { nombre: 'usuario_permisos_historial_sin_vaciar', habilitado: 'O' },
        { nombre: 'usuario_permisos_historial_solo_lectura', habilitado: 'O' },
      ]);
    });
  });

  describe.each(TABLAS)('%s con el rol de la api', function (tabla) {
    it('con contexto A solo ve las filas de A', async function () {
      const resultado = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        return {
          total: await contar(cliente, tabla),
          deB: await contar(cliente, tabla, 'empresa_id = $1', [semilla.empresaId]),
          filaA: await contar(cliente, tabla, 'id = $1', [filasA[tabla]]),
          filaB: await contar(cliente, tabla, 'id = $1', [filasB[tabla]]),
        };
      });

      expect(resultado).toEqual({ total: conteosA[tabla], deB: 0, filaA: 1, filaB: 0 });
    });

    it('con contexto A no actualiza ni borra filas de B', async function () {
      const resultado = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const actualizadas = await cliente.query(
          `UPDATE "${tabla}" SET actualizado_en = now() WHERE id = $1`,
          [filasB[tabla]],
        );
        const borradas = await cliente.query(`DELETE FROM "${tabla}" WHERE id = $1`, [
          filasB[tabla],
        ]);
        return { actualizadas: actualizadas.rowCount, borradas: borradas.rowCount };
      });

      expect(resultado).toEqual({ actualizadas: 0, borradas: 0 });
    });

    it('con contexto A rechaza insertar o mover una fila a la empresa B', async function () {
      const errores = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const nueva = filaNueva(tabla, semilla.empresaId);
        return {
          insertar: await errorDe(cliente, nueva.sql, nueva.valores),
          mover: await errorDe(cliente, `UPDATE "${tabla}" SET empresa_id = $1 WHERE id = $2`, [
            semilla.empresaId,
            filasA[tabla],
          ]),
        };
      });

      if (tabla === 'usuario_permisos_historial') {
        expect(errores.insertar?.message).toBe(MENSAJE_HISTORIAL_INMUTABLE);
        expect(errores.mover?.message).toBe(MENSAJE_HISTORIAL_INMUTABLE);
      } else {
        expect(errores.insertar?.code).toBe(VIOLA_POLITICA);
        expect(errores.insertar?.message).toContain('row-level security');
        if (tabla === 'usuarios') {
          expect(errores.mover?.message).toBe('usuarios_empresa_inmutable');
        } else {
          expect(errores.mover?.code).toBe(VIOLA_POLITICA);
        }
      }
    });

    it('sin contexto no lee ninguna fila ni puede escribir', async function () {
      const resultado = await enTransaccionApp(null, async function (cliente) {
        const nueva = filaNueva(tabla, EMPRESA_INICIAL_ID);
        const actualizadas = await cliente.query(
          `UPDATE "${tabla}" SET actualizado_en = now() WHERE id = $1`,
          [filasA[tabla]],
        );
        return {
          total: await contar(cliente, tabla),
          actualizadas: actualizadas.rowCount,
          insertar: await errorDe(cliente, nueva.sql, nueva.valores),
        };
      });

      expect(resultado.total).toBe(0);
      expect(resultado.actualizadas).toBe(0);
      if (tabla === 'usuario_permisos_historial') {
        expect(resultado.insertar?.message).toBe(MENSAJE_HISTORIAL_INMUTABLE);
      } else {
        expect(resultado.insertar?.code).toBe(VIOLA_POLITICA);
      }
    });
  });

  describe('contexto por transacción', function () {
    it.each(['COMMIT', 'ROLLBACK', 'error'])(
      'el contexto desaparece tras %s al reutilizar la conexión',
      async function (fin) {
        const unaConexion = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
        try {
          const cliente = await unaConexion.connect();
          const pid = (await cliente.query<{ pid: number }>('SELECT pg_backend_pid() AS "pid"'))
            .rows[0].pid;
          await cliente.query('BEGIN');
          await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [
            String(EMPRESA_INICIAL_ID),
          ]);
          const dentro = await contar(cliente, 'usuarios');
          if (fin === 'error') {
            await cliente.query('SELECT 1 / 0').catch(function () {
              return null;
            });
            await cliente.query('ROLLBACK');
          } else {
            await cliente.query(fin);
          }
          cliente.release();

          const reutilizada = await unaConexion.connect();
          const despues = await reutilizada.query<{
            pid: number;
            valor: string | null;
            usuarios: number;
            suscripciones: number;
            historial: number;
          }>(
            `SELECT pg_backend_pid() AS "pid", current_setting('app.empresa_id', true) AS "valor",
                    (SELECT count(*)::int FROM usuarios) AS "usuarios",
                    (SELECT count(*)::int FROM suscripciones_push) AS "suscripciones",
                    (SELECT count(*)::int FROM usuario_permisos_historial) AS "historial"`,
          );
          reutilizada.release();

          expect(dentro).toBe(conteosA.usuarios);
          expect(despues.rows[0].pid).toBe(pid);
          expect(despues.rows[0].valor || null).toBeNull();
          expect(despues.rows[0]).toMatchObject({ usuarios: 0, suscripciones: 0, historial: 0 });
        } finally {
          await unaConexion.end();
        }
      },
    );
  });

  describe('flujos de la api con RLS', function () {
    let tokenA: string;
    let tokenB: string;

    beforeAll(async function () {
      tokenA = await entrar(
        process.env.SEMILLA_DUENO_TELEFONO as string,
        process.env.SEMILLA_DUENO_CONTRASENA as string,
        HOST_A,
      );
      tokenB = await entrar(semilla.usuarios.dueno.telefono, CONTRASENA_EMPRESA_B, HOST_EMPRESA_B);
    });

    it('el inicio de sesión busca la cuenta en la empresa del subdominio', async function () {
      await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', HOST_A)
        .send({ telefono: semilla.usuarios.dueno.telefono, contrasena: CONTRASENA_EMPRESA_B })
        .expect(401);
      await entrar(telefono('01'), CONTRASENA, HOST_A);
    });

    it('el perfil y la carga de permisos de cada sesión salen de su empresa', async function () {
      const perfilA = await como(tokenA, 'get', '/seguridad/perfil', HOST_A).expect(200);
      const perfilB = await como(tokenB, 'get', '/seguridad/perfil', HOST_EMPRESA_B).expect(200);
      const permisosA = await como(
        tokenA,
        'get',
        `/seguridad/usuarios/${usuarioA}/permisos`,
      ).expect(200);
      await como(tokenA, 'get', `/seguridad/usuarios/${filasB.usuarios}/permisos`).expect(404);

      expect(perfilA.body).toMatchObject({ telefono: process.env.SEMILLA_DUENO_TELEFONO });
      expect(perfilB.body).toMatchObject({ id: semilla.usuarios.dueno.id });
      expect(Array.isArray((perfilA.body as { permisos: string[] }).permisos)).toBe(true);
      expect(permisosA.body).toBeDefined();
    });

    it('el historial de permisos solo muestra entradas de la empresa de la sesión', async function () {
      const propio = await como(
        tokenA,
        'get',
        `/seguridad/usuarios/${usuarioA}/permisos/historial`,
      ).expect(200);
      await como(
        tokenA,
        'get',
        `/seguridad/usuarios/${semilla.usuarios.dueno.id}/permisos/historial`,
      ).expect(404);

      expect(JSON.stringify(propio.body)).toContain('alertas.ver');
    });

    it('una suscripción push queda en la empresa de la sesión y la otra empresa no puede tomarla', async function () {
      const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;

      await como(tokenA, 'put', '/push/suscripcion')
        .send({ endpoint, p256dh: P256DH, auth: AUTH })
        .expect(204);
      const ajena = await como(tokenB, 'put', '/push/suscripcion', HOST_EMPRESA_B)
        .send({ endpoint, p256dh: P256DH, auth: AUTH })
        .expect(409);

      const fila = await clientePropietario().suscripcionPush.findUniqueOrThrow({
        where: { endpoint },
      });
      await clientePropietario().suscripcionPush.delete({ where: { endpoint } });
      expect(fila.empresaId).toBe(EMPRESA_INICIAL_ID);
      expect((ajena.body as { message: string }).message).toBe(MENSAJE_SUSCRIPCION_AJENA);
    });

    it('la regla del último desarrollador activo cuenta todas las empresas con la función acotada, también desde el servicio', async function () {
      const global = await enTransaccionApp(EMPRESA_INICIAL_ID, async function (cliente) {
        const { rows } = await cliente.query<{ total: number }>(
          'SELECT contar_desarrolladores_activos() AS "total"',
        );
        return {
          funcion: rows[0].total,
          visibles: await contar(cliente, 'usuarios', "clase = 'desarrollador' AND activo"),
        };
      });
      const real = await clientePropietario().usuario.count({
        where: { clase: 'desarrollador', activo: true },
      });
      expect(global.funcion).toBe(real);
      expect(global.visibles).toBeLessThan(real);

      expect(
        await cambiarUsuarioComoDesarrollador(
          app,
          EMPRESA_INICIAL_ID,
          desarrolladoresA[0],
          desarrolladoresA[1],
          { activo: false },
        ),
      ).toMatchObject({ status: 200 });

      const activos = await clientePropietario().usuario.findMany({
        where: { id: { in: [...desarrolladoresA, desarrolladorB] } },
        select: { id: true, activo: true },
        orderBy: { id: 'asc' },
      });
      expect(activos).toEqual([
        { id: desarrolladoresA[0], activo: true },
        { id: desarrolladoresA[1], activo: false },
        { id: desarrolladorB, activo: true },
      ]);
    });
  });
});
