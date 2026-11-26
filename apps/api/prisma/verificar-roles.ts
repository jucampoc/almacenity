import 'dotenv/config';
import pg from 'pg';
import {
  codigoDeSalida,
  OPCIONES_SOLO_LECTURA,
  SALIDA_ERROR,
  verificarMigracionRoles,
} from './verificacion-roles';

const VARIABLE_CONEXION = 'DATABASE_URL_VERIFICACION';
const MENSAJE_SIN_URL = `Define ${VARIABLE_CONEXION} con la conexión a la copia de la base que quieres verificar. La verificación no usa DATABASE_URL ni DATABASE_URL_MIGRACIONES.`;
const MENSAJE_ERROR = 'No se pudo completar la verificación';

async function principal(): Promise<number> {
  const url = process.env[VARIABLE_CONEXION];
  if (!url) {
    console.error(MENSAJE_SIN_URL);
    return SALIDA_ERROR;
  }
  const cliente = new pg.Client({ connectionString: url, options: OPCIONES_SOLO_LECTURA });
  try {
    await cliente.connect();
    const { baseDeDatos, resultado } = await verificarMigracionRoles(cliente);
    console.log(JSON.stringify({ baseDeDatos, ...resultado }, null, 2));
    return codigoDeSalida(resultado);
  } catch (error) {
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
