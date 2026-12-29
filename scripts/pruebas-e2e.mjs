import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  ajustarPrivilegiosApp,
  ajustarPrivilegiosOperadoresAdmin,
  ajustarPrivilegiosPlataforma,
  crearRoles,
  credencialesDe,
  prepararBase,
  urlConCredenciales,
} from './roles-base.mjs';

const RAIZ = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const ARCHIVO_ENTORNO = join(RAIZ, 'apps', 'api', '.env');
const URL_E2E_POR_DEFECTO =
  'postgresql://almacenity:almacenity@localhost:5432/almacenity_e2e?schema=public';
const SUFIJO_E2E = '_e2e';
const SERVIDORES_LOCALES = ['localhost', '127.0.0.1', '::1', '[::1]'];
const TELEFONOS_SEMILLA = {
  administrador: '3000000000',
  encargada: '3000000001',
  empacador: '3000000002',
  distribuidor: '3000000003',
  cliente: '3000000004',
};
const ROL_MIGRACIONES_E2E = 'almacenity_migraciones_e2e';
const ROL_APP_E2E = 'almacenity_app_e2e';
const ROL_PLATAFORMA_E2E = 'almacenity_plataforma_e2e';
const ROL_OPERADORES_ADMIN_E2E = 'almacenity_operadores_admin_e2e';

function detener(mensaje) {
  console.error(`\n${mensaje}\n`);
  process.exit(1);
}

function destino(url) {
  const direccion = new URL(url);
  const servidor = SERVIDORES_LOCALES.includes(direccion.hostname)
    ? 'localhost'
    : direccion.hostname;
  return {
    servidor: `${servidor}:${direccion.port || '5432'}`,
    base: decodeURIComponent(direccion.pathname.slice(1)),
  };
}

function ejecutar(argumentos, entorno) {
  const resultado = spawnSync('npm', argumentos, { cwd: RAIZ, env: entorno, stdio: 'inherit' });
  return resultado.status ?? 1;
}

function claveAleatoria() {
  return randomBytes(24).toString('hex');
}

async function conCliente(url, operacion) {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    return await operacion(cliente);
  } finally {
    await cliente.end();
  }
}

async function recrearBase(url, base, roles) {
  const mantenimiento = new URL(url);
  mantenimiento.pathname = '/postgres';
  mantenimiento.search = '';
  await conCliente(mantenimiento.toString(), async function (cliente) {
    const [fila] = (
      await cliente.query('SELECT rolsuper FROM pg_roles WHERE rolname = current_user')
    ).rows;
    if (!fila?.rolsuper) {
      throw new Error('DATABASE_URL_E2E debe usar un superusuario para crear la base y sus roles');
    }
    const nombre = cliente.escapeIdentifier(base);
    await cliente.query(`DROP DATABASE IF EXISTS ${nombre} WITH (FORCE)`);
    await crearRoles(cliente, roles);
    await cliente.query(`CREATE DATABASE ${nombre}`);
  });
  await conCliente(url, function (cliente) {
    return prepararBase(cliente, { base, ...roles });
  });
}

if (existsSync(ARCHIVO_ENTORNO)) {
  process.loadEnvFile(ARCHIVO_ENTORNO);
}

const urlDesarrollo = process.env.DATABASE_URL;
const urlE2e = process.env.DATABASE_URL_E2E || URL_E2E_POR_DEFECTO;
const e2e = destino(urlE2e);

if (!e2e.base.endsWith(SUFIJO_E2E)) {
  detener(
    `DATABASE_URL_E2E apunta a la base "${e2e.base}". La base de las pruebas e2e debe terminar en "${SUFIJO_E2E}" porque se elimina y se vuelve a crear en cada corrida.`,
  );
}
if (urlDesarrollo) {
  const desarrollo = destino(urlDesarrollo);
  if (desarrollo.servidor === e2e.servidor && desarrollo.base === e2e.base) {
    detener(
      'DATABASE_URL_E2E apunta a la misma base que DATABASE_URL (desarrollo). Las pruebas e2e nunca deben usar la base de desarrollo.',
    );
  }
}

const roles = {
  migraciones: { usuario: ROL_MIGRACIONES_E2E, clave: claveAleatoria() },
  app: { usuario: ROL_APP_E2E, clave: claveAleatoria() },
  plataforma: { usuario: ROL_PLATAFORMA_E2E, clave: claveAleatoria() },
  operadoresAdmin: { usuario: ROL_OPERADORES_ADMIN_E2E, clave: claveAleatoria() },
};
const urlMigraciones = urlConCredenciales(urlE2e, roles.migraciones);
const urlApp = urlConCredenciales(urlE2e, roles.app);
const urlPlataforma = urlConCredenciales(urlE2e, roles.plataforma);
const urlOperadoresAdmin = urlConCredenciales(urlE2e, roles.operadoresAdmin);
if (credencialesDe(urlE2e).usuario === ROL_APP_E2E) {
  detener('DATABASE_URL_E2E debe ser un usuario administrador, no el rol de la api.');
}

console.log(
  `Preparando la base de pruebas ${e2e.base} en ${e2e.servidor} con los roles ${ROL_MIGRACIONES_E2E}, ${ROL_APP_E2E}, ${ROL_PLATAFORMA_E2E} y ${ROL_OPERADORES_ADMIN_E2E}…`,
);
try {
  await recrearBase(urlE2e, e2e.base, roles);
} catch (error) {
  detener(`No se pudo recrear la base ${e2e.base}: ${error.message}`);
}

const directorioArchivos = mkdtempSync(join(tmpdir(), 'almacenity-e2e-'));
const entorno = {
  ...process.env,
  DATABASE_URL: urlApp,
  DATABASE_URL_MIGRACIONES: urlMigraciones,
  DATABASE_URL_PLATAFORMA: urlPlataforma,
  ALMACENAMIENTO_DIRECTORIO: directorioArchivos,
  SEMILLA_DEMO: 'false',
  SEMILLA_DUENO_NOMBRE_USUARIO: 'administrador',
  SEMILLA_DUENO_TELEFONO: TELEFONOS_SEMILLA.administrador,
};
delete entorno.DATABASE_URL_ADMIN;
delete entorno.DATABASE_URL_E2E;
delete entorno.DATABASE_URL_OPERADORES_ADMIN;

let estado = ejecutar(['run', 'prisma:deploy', '-w', '@almacenity/api'], entorno);
if (estado === 0) {
  try {
    await conCliente(urlE2e, async function (cliente) {
      await ajustarPrivilegiosApp(cliente, roles);
      await ajustarPrivilegiosPlataforma(cliente, { base: e2e.base, ...roles });
      await ajustarPrivilegiosOperadoresAdmin(cliente, { base: e2e.base, ...roles });
    });
  } catch (error) {
    console.error(
      `\nNo se pudieron ajustar los privilegios de ${ROL_APP_E2E}, ${ROL_PLATAFORMA_E2E} y ${ROL_OPERADORES_ADMIN_E2E}: ${error.message}\n`,
    );
    estado = 1;
  }
}
if (estado === 0) {
  estado = ejecutar(['run', 'prisma:seed', '-w', '@almacenity/api'], entorno);
}
if (estado === 0) {
  await conCliente(urlE2e, async function (cliente) {
    for (const [nombreUsuario, telefono] of Object.entries(TELEFONOS_SEMILLA)) {
      await cliente.query(
        'UPDATE usuarios SET telefono = $2 WHERE empresa_id = 1 AND nombre_usuario = $1',
        [nombreUsuario, telefono],
      );
    }
  });
}
if (estado === 0) {
  estado = ejecutar(['run', 'test:e2e', '-w', '@almacenity/api', '--', ...process.argv.slice(2)], {
    ...entorno,
    DATABASE_URL_OPERADORES_ADMIN: urlOperadoresAdmin,
  });
}
rmSync(directorioArchivos, { recursive: true, force: true });
process.exit(estado);
