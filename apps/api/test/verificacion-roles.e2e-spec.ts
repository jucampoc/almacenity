import 'dotenv/config';
import { hash } from 'bcryptjs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import pg from 'pg';
import type { PrismaClient, Rol, TipoPermisoUsuario } from './../src/generated/prisma/client';
import {
  ESTADO_REQUIERE_RESOLUCION,
  ESTADO_SIN_BLOQUEOS,
  OPCIONES_SOLO_LECTURA,
  SALIDA_ERROR,
  SALIDA_REQUIERE_RESOLUCION,
  SALIDA_SIN_BLOQUEOS,
  verificarMigracionRoles,
  type ResultadoVerificacion,
} from './../prisma/verificacion-roles';
import { limpiarEmpresaB, sembrarEmpresaB } from './aislamiento/semilla-empresa-b';
import { clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990052';
const NOMBRE_PRUEBA = 'Verificación roles e2e';
const CORREO_PRUEBA = 'verificacion-roles@e2e.prueba';
const RAIZ_API = join(__dirname, '..');

interface Caso {
  id: number;
  telefono: string;
}

function urlPrueba(): string {
  const url = process.env.DATABASE_URL_MIGRACIONES;
  if (!url || !new URL(url).pathname.endsWith('_e2e')) {
    throw new Error('Esta prueba solo se ejecuta contra una base _e2e.');
  }
  return url;
}

function ejecutarCli(entorno: Record<string, string | undefined>) {
  return spawnSync(
    process.execPath,
    [
      join(RAIZ_API, '..', '..', 'node_modules', 'ts-node', 'dist', 'bin.js'),
      'prisma/verificar-roles.ts',
    ],
    { cwd: RAIZ_API, encoding: 'utf8', env: entorno, timeout: 120000 },
  );
}

describe('Verificación previa de la migración de roles (e2e)', function () {
  let prisma: PrismaClient;
  let lector: pg.Client;
  let empresaB: number;
  const casos: Record<string, Caso> = {};
  let secuencia = 0;

  async function crearUsuario(
    nombreCaso: string,
    rol: Rol,
    ajustes: [string, TipoPermisoUsuario][],
    empresaId = 1,
    activo = true,
  ): Promise<void> {
    secuencia++;
    const telefono = `${PREFIJO_TELEFONO}${String(secuencia).padStart(3, '0')}`;
    const usuario = await prisma.usuario.create({
      data: {
        empresaId,
        nombre: `${NOMBRE_PRUEBA} ${nombreCaso}`,
        telefono,
        correo: secuencia === 1 ? CORREO_PRUEBA : null,
        rol,
        activo,
        contrasenaHash: await hash('clave-verificacion', 4),
      },
    });
    for (const [permiso, tipo] of ajustes) {
      await poolPropietario().query(
        `INSERT INTO "usuario_permisos" ("empresa_id", "usuario_id", "permiso", "tipo", "asignado_por", "actualizado_en")
         VALUES ($1, $2, $3, $4, $2, now())`,
        [empresaId, usuario.id, permiso, tipo],
      );
    }
    casos[nombreCaso] = { id: usuario.id, telefono };
  }

  async function limpiar(): Promise<void> {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.usuarioPermiso.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  async function huella(): Promise<string> {
    const [fila] = await prisma.$queryRawUnsafe<{ huella: string }[]>(
      `SELECT md5(
         (SELECT coalesce(string_agg(to_jsonb(u)::text, '|' ORDER BY u.id), '') FROM usuarios u) ||
         (SELECT coalesce(string_agg(to_jsonb(p)::text, '|' ORDER BY p.id), '') FROM usuario_permisos p)
       ) AS huella`,
    );
    return fila.huella;
  }

  function delCaso(resultado: ResultadoVerificacion, nombreCaso: string) {
    const id = casos[nombreCaso].id;
    return {
      bloqueos: resultado.bloqueos.filter(function (bloqueo) {
        return bloqueo.usuarioId === id;
      }),
      avisos: resultado.avisos.filter(function (aviso) {
        return aviso.usuarioId === id;
      }),
      derivados: resultado.rolesDerivados.filter(function (derivado) {
        return derivado.usuarioIds.includes(id);
      }),
    };
  }

  beforeAll(async function () {
    prisma = clientePropietario();
    await limpiar();
    await limpiarEmpresaB(prisma);
    empresaB = (await sembrarEmpresaB(prisma)).empresaId;
    lector = new pg.Client({ connectionString: urlPrueba(), options: OPCIONES_SOLO_LECTURA });
    await lector.connect();
  });

  afterAll(async function () {
    await lector.end();
    await limpiar();
    await limpiarEmpresaB(prisma);
  });

  describe('sin ajustes', function () {
    beforeAll(async function () {
      await crearUsuario('dueno limpio', 'dueno', []);
      await crearUsuario('cliente limpio', 'cliente', []);
      await crearUsuario('encargada sin efecto', 'encargada', [['productos.ver', 'concedido']]);
    });

    it('los usuarios sin ajustes efectivos no aparecen como bloqueos ni roles derivados', async function () {
      const { baseDeDatos, resultado } = await verificarMigracionRoles(lector);

      expect(baseDeDatos.endsWith('_e2e')).toBe(true);
      for (const nombreCaso of ['dueno limpio', 'cliente limpio', 'encargada sin efecto']) {
        expect(delCaso(resultado, nombreCaso)).toEqual({ bloqueos: [], avisos: [], derivados: [] });
      }
      expect(resultado.revisado.empresas).toBeGreaterThanOrEqual(2);
    });

    it('sin bloqueos en la base, el comando informa «sin bloqueos» y termina con código 0', async function () {
      const { resultado } = await verificarMigracionRoles(lector);
      expect(resultado.bloqueos).toEqual([]);

      const ejecucion = ejecutarCli({ ...process.env, DATABASE_URL_VERIFICACION: urlPrueba() });

      expect(ejecucion.status).toBe(SALIDA_SIN_BLOQUEOS);
      expect((JSON.parse(ejecucion.stdout) as ResultadoVerificacion).estado).toBe(
        ESTADO_SIN_BLOQUEOS,
      );
    });
  });

  describe('con bloqueos', function () {
    beforeAll(async function () {
      await crearUsuario('dueno ajustado', 'dueno', [['reportes.ver', 'quitado']]);
      await crearUsuario('cliente ajustado', 'cliente', [['productos.ver', 'concedido']], 1, false);
      await crearUsuario('cliente de B', 'cliente', [['mis_pedidos.ver', 'quitado']], empresaB);
      await crearUsuario('encargada con usuarios', 'encargada', [
        ['usuarios.gestionar', 'concedido'],
      ]);
      await crearUsuario('empacador derivado 1', 'empacador', [['reportes.ver', 'concedido']]);
      await crearUsuario('empacador derivado 2', 'empacador', [['reportes.ver', 'concedido']]);
      await crearUsuario('desarrollador ajustado', 'desarrollador', [['costos.ver', 'quitado']]);
      await crearUsuario('codigo desconocido', 'distribuidor', [
        ['codigo.inexistente', 'concedido'],
      ]);
    });

    it('detecta cada clase de bloqueo con la empresa, el usuario y los permisos', async function () {
      const { resultado } = await verificarMigracionRoles(lector);

      expect(resultado.estado).toBe(ESTADO_REQUIERE_RESOLUCION);
      expect(delCaso(resultado, 'dueno ajustado').bloqueos).toEqual([
        expect.objectContaining({
          tipo: 'dueno_con_ajustes',
          empresaId: 1,
          diferencia: { agregados: [], quitados: ['reportes.ver'] },
        }),
      ]);
      expect(delCaso(resultado, 'cliente ajustado').bloqueos).toEqual([
        expect.objectContaining({ tipo: 'cliente_con_ajustes', empresaId: 1, activo: false }),
      ]);
      expect(delCaso(resultado, 'cliente de B').bloqueos).toEqual([
        expect.objectContaining({ tipo: 'cliente_con_ajustes', empresaId: empresaB }),
      ]);
      expect(delCaso(resultado, 'encargada con usuarios').bloqueos).toEqual([
        expect.objectContaining({ tipo: 'empleado_con_permiso_de_dueno', rol: 'encargada' }),
      ]);
    });

    it('prevé un solo rol derivado para empleados con la misma combinación y avisa lo que no bloquea', async function () {
      const { resultado } = await verificarMigracionRoles(lector);

      const derivado = delCaso(resultado, 'empacador derivado 1').derivados;
      expect(derivado).toEqual([
        {
          empresaId: 1,
          rolBase: 'empacador',
          usuarioIds: [casos['empacador derivado 1'].id, casos['empacador derivado 2'].id],
          diferencia: { agregados: ['reportes.ver'], quitados: [] },
        },
      ]);
      expect(delCaso(resultado, 'desarrollador ajustado')).toMatchObject({
        bloqueos: [],
        avisos: [expect.objectContaining({ tipo: 'ajustes_sin_efecto_desarrollador' })],
      });
      expect(delCaso(resultado, 'codigo desconocido')).toMatchObject({
        bloqueos: [],
        avisos: [
          expect.objectContaining({
            tipo: 'permiso_desconocido',
            permisos: ['codigo.inexistente'],
          }),
        ],
      });
    });

    it('no escribe: los datos no cambian y la conexión rechaza escrituras', async function () {
      const antes = await huella();

      await verificarMigracionRoles(lector);

      expect(await huella()).toBe(antes);
      await expect(
        lector.query('UPDATE usuarios SET nombre = nombre WHERE id = $1', [
          casos['dueno ajustado'].id,
        ]),
      ).rejects.toMatchObject({ code: '25006' });
      await expect(
        lector.query('CREATE TABLE verificacion_prohibida (id int)'),
      ).rejects.toMatchObject({
        code: '25006',
      });
    });

    it('el comando termina con código 2 y no imprime URLs ni datos personales', function () {
      const url = urlPrueba();
      const ejecucion = ejecutarCli({ ...process.env, DATABASE_URL_VERIFICACION: url });

      expect(ejecucion.status).toBe(SALIDA_REQUIERE_RESOLUCION);
      const informe = JSON.parse(ejecucion.stdout) as ResultadoVerificacion & {
        baseDeDatos: string;
      };
      expect(informe.estado).toBe(ESTADO_REQUIERE_RESOLUCION);
      expect(informe.baseDeDatos.endsWith('_e2e')).toBe(true);
      const salida = `${ejecucion.stdout}${ejecucion.stderr}`;
      expect(salida).not.toContain(url);
      expect(salida).not.toContain(new URL(url).password);
      expect(salida).not.toContain(NOMBRE_PRUEBA);
      expect(salida).not.toContain(CORREO_PRUEBA);
      expect(salida).not.toContain(PREFIJO_TELEFONO);
      expect(salida).not.toContain('Usuario B');
    });
  });

  it('el comando exige DATABASE_URL_VERIFICACION y no usa otras conexiones', function () {
    const entorno = { ...process.env, DATABASE_URL_VERIFICACION: '' };

    const ejecucion = ejecutarCli(entorno);

    expect(ejecucion.status).toBe(SALIDA_ERROR);
    expect(ejecucion.stderr).toContain('DATABASE_URL_VERIFICACION');
    expect(ejecucion.stdout).toBe('');
  });

  it('un fallo de conexión termina con código 1 sin imprimir la URL', function () {
    const url = new URL(urlPrueba());
    url.port = '1';

    const ejecucion = ejecutarCli({ ...process.env, DATABASE_URL_VERIFICACION: url.toString() });

    expect(ejecucion.status).toBe(SALIDA_ERROR);
    const salida = `${ejecucion.stdout}${ejecucion.stderr}`;
    expect(salida).toContain('No se pudo completar la verificación');
    expect(salida).not.toContain(url.toString());
    expect(salida).not.toContain(url.password);
    expect(salida).not.toContain(url.host);
  });
});
