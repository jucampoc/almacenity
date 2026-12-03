import { config } from 'dotenv';
import pg from 'pg';
import {
  auditarIdentidades,
  codigoDeSalida,
  ErrorAuditoria,
  OPCIONES_SOLO_LECTURA,
  SALIDA_ERROR,
} from './auditoria-identidades';
import { motivoDeRechazo, VARIABLE_CONEXION } from './conexion-auditoria-identidades';

const MENSAJE_ERROR = 'No se pudo completar la auditoría';

function leerArchivoEnv(): Record<string, string> {
  const archivo: Record<string, string> = {};
  config({ processEnv: archivo, quiet: true });
  return archivo;
}

async function principal(): Promise<number> {
  const rechazo = motivoDeRechazo(process.env, leerArchivoEnv());
  if (rechazo) {
    console.error(rechazo);
    return SALIDA_ERROR;
  }
  const cliente = new pg.Client({
    connectionString: process.env[VARIABLE_CONEXION],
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
