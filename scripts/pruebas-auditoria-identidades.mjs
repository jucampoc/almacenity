import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const IMAGEN = 'pgvector/pgvector:pg17';
const CONTENEDOR = `almacenity-auditoria-desechable-${randomBytes(4).toString('hex')}`;
const CLAVE = randomBytes(24).toString('hex');
const INTENTOS_LISTO = 60;

function docker(argumentos, opciones = {}) {
  return spawnSync('docker', argumentos, { encoding: 'utf8', ...opciones });
}

function esperar(milisegundos) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milisegundos);
}

function crearContenedor() {
  const resultado = docker([
    'run',
    '-d',
    '--rm',
    '--name',
    CONTENEDOR,
    '--label',
    'almacenity.prueba=auditoria-identidades',
    '-e',
    'POSTGRES_USER=administrador_desechable',
    '-e',
    `POSTGRES_PASSWORD=${CLAVE}`,
    '-e',
    'POSTGRES_DB=administracion_desechable',
    '-p',
    '127.0.0.1::5432',
    '--tmpfs',
    '/var/lib/postgresql/data',
    IMAGEN,
  ]);
  if (resultado.status !== 0) {
    throw new Error('No se pudo crear el contenedor PostgreSQL desechable.');
  }
}

function puertoDelContenedor() {
  const resultado = docker(['port', CONTENEDOR, '5432/tcp']);
  const puerto = /:(\d+)\s*$/m.exec(resultado.stdout ?? '')?.[1];
  if (resultado.status !== 0 || !puerto) {
    throw new Error('No se pudo obtener el puerto del contenedor desechable.');
  }
  return puerto;
}

function esperarListo() {
  for (let intento = 0; intento < INTENTOS_LISTO; intento += 1) {
    const resultado = docker([
      'exec',
      CONTENEDOR,
      'psql',
      '-U',
      'administrador_desechable',
      '-d',
      'administracion_desechable',
      '-h',
      '127.0.0.1',
      '-tAc',
      'SELECT 1',
    ]);
    if (resultado.status === 0) {
      return;
    }
    esperar(1000);
  }
  throw new Error('El PostgreSQL desechable no respondió a tiempo.');
}

function eliminarContenedor() {
  docker(['rm', '-f', '-v', CONTENEDOR]);
}

function principal() {
  try {
    crearContenedor();
    esperarListo();
    const url = `postgresql://administrador_desechable:${CLAVE}@127.0.0.1:${puertoDelContenedor()}/administracion_desechable`;
    const entorno = { ...process.env, AUDITORIA_DESECHABLE_URL_ADMIN: url };
    delete entorno.DATABASE_URL_AUDITORIA_IDENTIDADES;
    const prueba = spawnSync(
      'node',
      [
        '--experimental-vm-modules',
        '../../node_modules/jest/bin/jest.js',
        '--config',
        './prisma/jest-auditoria-identidades.json',
        '--runInBand',
      ],
      { cwd: resolve(RAIZ, 'apps', 'api'), env: entorno, stdio: 'inherit' },
    );
    return prueba.status ?? 1;
  } catch (error) {
    console.error(`\n${error.message}\n`);
    return 1;
  } finally {
    eliminarContenedor();
  }
}

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, function () {
    eliminarContenedor();
    process.exit(1);
  });
}

process.exitCode = principal();
