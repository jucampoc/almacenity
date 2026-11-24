import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { credencialesDe, crearRoles, prepararBase } from './roles-base.mjs';

const RAIZ = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const ARCHIVO_ENTORNO = join(RAIZ, 'apps', 'api', '.env');
const VARIABLES = ['DATABASE_URL_ADMIN', 'DATABASE_URL_MIGRACIONES', 'DATABASE_URL'];

function detener(mensaje) {
  console.error(`\n${mensaje}\n`);
  process.exit(1);
}

if (existsSync(ARCHIVO_ENTORNO)) {
  process.loadEnvFile(ARCHIVO_ENTORNO);
}

const faltantes = VARIABLES.filter(function (variable) {
  return !process.env[variable];
});
if (faltantes.length > 0) {
  detener(
    `Faltan variables: ${faltantes.join(', ')}. DATABASE_URL_ADMIN es un usuario administrador (superusuario); DATABASE_URL_MIGRACIONES y DATABASE_URL llevan las credenciales de almacenity_migraciones y almacenity_app.`,
  );
}

const admin = credencialesDe(process.env.DATABASE_URL_ADMIN);
const migraciones = credencialesDe(process.env.DATABASE_URL_MIGRACIONES);
const app = credencialesDe(process.env.DATABASE_URL);

if (
  new Set([admin.base, migraciones.base, app.base]).size !== 1 ||
  new Set([admin.servidor, migraciones.servidor, app.servidor]).size !== 1
) {
  detener(
    'DATABASE_URL_ADMIN, DATABASE_URL_MIGRACIONES y DATABASE_URL deben apuntar a la misma base.',
  );
}
if (new Set([admin.usuario, migraciones.usuario, app.usuario]).size !== 3) {
  detener(
    'El administrador, el rol de migraciones y el rol de la api deben ser usuarios distintos.',
  );
}
if (!migraciones.clave || !app.clave) {
  detener('DATABASE_URL_MIGRACIONES y DATABASE_URL deben incluir una contraseña.');
}

const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL_ADMIN });
try {
  await cliente.connect();
  const [fila] = (await cliente.query('SELECT rolsuper FROM pg_roles WHERE rolname = current_user'))
    .rows;
  if (!fila?.rolsuper) {
    detener('DATABASE_URL_ADMIN debe ser un superusuario para crear roles y cambiar propietarios.');
  }
  await crearRoles(cliente, { migraciones, app });
  await prepararBase(cliente, { base: app.base, migraciones, app });
  console.log(
    `Roles ${migraciones.usuario} y ${app.usuario} listos en la base ${app.base}. Vuelve a ejecutar este comando después de cada "npm run db:deploy".`,
  );
} catch (error) {
  detener(`No se pudieron preparar los roles: ${error.message}`);
} finally {
  await cliente.end();
}
