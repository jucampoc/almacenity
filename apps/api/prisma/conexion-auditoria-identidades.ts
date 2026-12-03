export const VARIABLE_CONEXION = 'DATABASE_URL_AUDITORIA_IDENTIDADES';

export const VARIABLES_EXCLUIDAS = [
  'DATABASE_URL',
  'DATABASE_URL_E2E',
  'DATABASE_URL_MIGRACIONES',
  'DATABASE_URL_PLATAFORMA',
  'DATABASE_URL_ADMIN',
  'DATABASE_URL_OPERADORES_ADMIN',
  'DATABASE_URL_VERIFICACION',
] as const;

const SERVIDORES_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export const MENSAJE_SIN_URL = `Define ${VARIABLE_CONEXION} solo en el comando, con la conexión a la copia autorizada que quieres auditar. La auditoría no la lee del archivo .env ni usa ninguna otra conexión del proyecto.`;
export const MENSAJE_URL_INVALIDA = `${VARIABLE_CONEXION} no es una cadena de conexión válida.`;

export type Variables = Record<string, string | undefined>;

export function destinoDe(url: string): string | null {
  try {
    const direccion = new URL(url);
    if (!direccion.protocol.startsWith('postgres')) {
      return null;
    }
    const servidor = SERVIDORES_LOCALES.has(direccion.hostname) ? 'local' : direccion.hostname;
    const base = decodeURIComponent(direccion.pathname.slice(1));
    return `${servidor}:${direccion.port || '5432'}/${base}`;
  } catch {
    return null;
  }
}

export function motivoDeRechazo(entorno: Variables, archivo: Variables): string | null {
  const url = entorno[VARIABLE_CONEXION];
  if (!url) {
    return MENSAJE_SIN_URL;
  }
  const destino = destinoDe(url);
  if (!destino) {
    return MENSAJE_URL_INVALIDA;
  }
  for (const variable of VARIABLES_EXCLUIDAS) {
    for (const valor of [entorno[variable], archivo[variable]]) {
      if (valor && destinoDe(valor) === destino) {
        return `${VARIABLE_CONEXION} apunta a la misma base que ${variable}. La auditoría solo se ejecuta sobre una copia autorizada.`;
      }
    }
  }
  return null;
}
