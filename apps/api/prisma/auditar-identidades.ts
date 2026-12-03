import { config } from 'dotenv';
import pg from 'pg';
import {
  auditarIdentidades,
  codigoDeSalida,
  ErrorAuditoria,
  OPCIONES_SOLO_LECTURA,
  SALIDA_ERROR,
} from './auditoria-identidades';

const VARIABLE_CONEXION = 'DATABASE_URL_AUDITORIA_IDENTIDADES';
const VARIABLES_EXCLUIDAS = [
  'DATABASE_URL',
  'DATABASE_URL_E2E',
  'DATABASE_URL_MIGRACIONES',
  'DATABASE_URL_PLATAFORMA',
  'DATABASE_URL_ADMIN',
  'DATABASE_URL_OPERADORES_ADMIN',
  'DATABASE_URL_VERIFICACION',
];
const SERVIDORES_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const MENSAJE_SIN_URL = `Define ${VARIABLE_CONEXION} solo en el comando, con la conexión a la copia autorizada que quieres auditar. La auditoría no la lee del archivo .env ni usa ninguna otra conexión del proyecto.`;
const MENSAJE_URL_INVALIDA = `${VARIABLE_CONEXION} no es una cadena de conexión válida.`;
const MENSAJE_ERROR = 'No se pudo completar la auditoría';

function destinoDe(url: string): string | null {
  try {
    const direccion = new URL(url);
    const servidor = SERVIDORES_LOCALES.has(direccion.hostname) ? 'local' : direccion.hostname;
    const base = decodeURIComponent(direccion.pathname.slice(1));
    return `${servidor}:${direccion.port || '5432'}/${base}`;
  } catch {
    return null;
  }
}

function variableQueCoincide(destino: string): string | null {
  const archivo: Record<string, string> = {};
  config({ processEnv: archivo, quiet: true });
  for (const variable of VARIABLES_EXCLUIDAS) {
    for (const valor of [process.env[variable], archivo[variable]]) {
      if (valor && destinoDe(valor) === destino) {
        return variable;
      }
    }
  }
  return null;
}

async function principal(): Promise<number> {
  const url = process.env[VARIABLE_CONEXION];
  if (!url) {
    console.error(MENSAJE_SIN_URL);
    return SALIDA_ERROR;
  }
  const destino = destinoDe(url);
  if (!destino) {
    console.error(MENSAJE_URL_INVALIDA);
    return SALIDA_ERROR;
  }
  const coincidente = variableQueCoincide(destino);
  if (coincidente) {
    console.error(
      `${VARIABLE_CONEXION} apunta a la misma base que ${coincidente}. La auditoría solo se ejecuta sobre una copia autorizada.`,
    );
    return SALIDA_ERROR;
  }
  const cliente = new pg.Client({
    connectionString: url,
    options: OPCIONES_SOLO_LECTURA,
    application_name: 'auditoria-identidades',
  });
  try {
    await cliente.connect();
    const { baseDeDatos, resultado } = await auditarIdentidades(cliente);
    console.log(JSON.stringify({ baseDeDatos, ...resultado }, null, 2));
    return codigoDeSalida(resultado);
  } catch (error) {
    if (error instanceof ErrorAuditoria) {
      console.error(`${MENSAJE_ERROR}: ${error.message}`);
      return SALIDA_ERROR;
    }
    const codigo = (error as { code?: unknown }).code;
    console.error(
      typeof codigo === 'string' ? `${MENSAJE_ERROR} (código ${codigo}).` : `${MENSAJE_ERROR}.`,
    );
    return SALIDA_ERROR;
  } finally {
    await cliente.end().catch(function () {
      return undefined;
    });
  }
}

void principal().then(function (codigo) {
  process.exitCode = codigo;
});
