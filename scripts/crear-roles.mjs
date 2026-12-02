import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  ajustarPrivilegiosOperadoresAdmin,
  credencialesDe,
  crearRoles,
  crearRolOperadoresAdmin,
  prepararBase,
} from './roles-base.mjs';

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
const plataforma = process.env.DATABASE_URL_PLATAFORMA
  ? credencialesDe(process.env.DATABASE_URL_PLATAFORMA)
  : undefined;
const operadoresAdmin = process.env.DATABASE_URL_OPERADORES_ADMIN
  ? credencialesDe(process.env.DATABASE_URL_OPERADORES_ADMIN)
  : undefined;
const destinos = [
  admin,
  migraciones,
  app,
  ...(plataforma ? [plataforma] : []),
  ...(operadoresAdmin ? [operadoresAdmin] : []),
];

if (
  new Set(
    destinos.map(function (destino) {
      return destino.base;
    }),
  ).size !== 1 ||
  new Set(
    destinos.map(function (destino) {
      return destino.servidor;
    }),
  ).size !== 1
) {
  detener(
    'DATABASE_URL_ADMIN, DATABASE_URL_MIGRACIONES, DATABASE_URL, DATABASE_URL_PLATAFORMA y DATABASE_URL_OPERADORES_ADMIN deben apuntar al mismo servidor y a la misma base.',
  );
}
if (
  new Set(
    destinos.map(function (destino) {
      return destino.usuario;
    }),
  ).size !== destinos.length
) {
  detener(
    'El administrador, el rol de migraciones, el rol de la api, el rol de plataforma y el rol de aprovisionamiento de operadores deben ser usuarios distintos.',
  );
}
if (
  !migraciones.clave ||
  !app.clave ||
  (plataforma && !plataforma.clave) ||
  (operadoresAdmin && !operadoresAdmin.clave)
) {
  detener(
    'DATABASE_URL_MIGRACIONES, DATABASE_URL, DATABASE_URL_PLATAFORMA y DATABASE_URL_OPERADORES_ADMIN deben incluir una contraseña.',
  );
}

async function prepararOperadoresAdmin(cliente) {
  try {
    await crearRolOperadoresAdmin(cliente, operadoresAdmin);
    await ajustarPrivilegiosOperadoresAdmin(cliente, { base: app.base, operadoresAdmin });
  } catch (error) {
    throw new Error(
      `el rol de aprovisionamiento de operadores falló con el código ${error.code ?? 'desconocido'}`,
    );
  }
}

const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL_ADMIN });
try {
  await cliente.connect();
  const [fila] = (await cliente.query('SELECT rolsuper FROM pg_roles WHERE rolname = current_user'))
    .rows;
  if (!fila?.rolsuper) {
    detener('DATABASE_URL_ADMIN debe ser un superusuario para crear roles y cambiar propietarios.');
  }
  await crearRoles(cliente, { migraciones, app, plataforma });
  await prepararBase(cliente, { base: app.base, migraciones, app, plataforma });
  if (operadoresAdmin) {
    await prepararOperadoresAdmin(cliente);
  }
  const listos = [migraciones.usuario, app.usuario, ...(plataforma ? [plataforma.usuario] : [])];
  console.log(
    `Roles ${listos.join(', ')} listos en la base ${app.base}. Vuelve a ejecutar este comando después de cada "npm run db:deploy".`,
  );
  if (!plataforma) {
    console.log(
      'DATABASE_URL_PLATAFORMA no está definida: el rol de plataforma no se creó ni se ajustó.',
    );
  }
  console.log(
    operadoresAdmin
      ? 'El rol de aprovisionamiento de operadores también quedó listo.'
      : 'DATABASE_URL_OPERADORES_ADMIN no está definida: el rol de aprovisionamiento de operadores no se creó ni se ajustó.',
  );
} catch (error) {
  detener(`No se pudieron preparar los roles: ${error.message}`);
} finally {
  await cliente.end();
}
