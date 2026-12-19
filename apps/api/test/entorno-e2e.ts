import { createECDH, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import {
  DOMINIO_E2E,
  ORIGEN_CENTRAL_E2E,
  ORIGEN_PLATAFORMA_E2E,
  TEXTOS_LEGALES_E2E,
} from './dominio-e2e';

const LIMITES_DE_PRUEBA: Record<string, string> = {
  LIMITE_PETICIONES_POR_MINUTO: '100000',
  LIMITE_INTENTOS_POR_TELEFONO: '100000',
  LIMITE_FALLOS_POR_IP: '100000',
  LIMITE_PUBLICO_POR_MINUTO: '100000',
  LIMITE_REGISTROS_POR_HORA: '100000',
  LIMITE_PEDIDOS_POR_HORA: '100000',
  LIMITE_PEDIDOS_EMPLEADO_POR_HORA: '100000',
  LIMITES_CUENTAS_VERIFICACION_MFA_POR_IP: '100000',
  LIMITES_CUENTAS_REAUTENTICACION_POR_IP: '100000',
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: '100000',
  LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_IP: '100000',
  LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_OPERACION: '100000',
  LIMITES_CUENTAS_VERIFICACION_CORREO_POR_IP: '100000',
  LIMITES_CUENTAS_RECLAMO_PERFIL_POR_IP: '100000',
  LIMITES_CUENTAS_RECLAMO_PERFIL_POR_OPERACION: '100000',
  ENLACES_EMISIONES_POR_IP: '100000',
  ENLACES_EMISIONES_POR_EMPRESA: '100000',
  ENLACES_FALLOS_CONSUMO_POR_IP: '100000',
};

const TEXTO_CLAVE_VAPID_E2E = 'clave VAPID ficticia de las pruebas e2e';

function clavesVapidDePrueba(): { publica: string; privada: string } {
  const privada = createHash('sha256').update(TEXTO_CLAVE_VAPID_E2E).digest();
  const curva = createECDH('prime256v1');
  curva.setPrivateKey(privada);
  return { publica: curva.getPublicKey('base64url'), privada: privada.toString('base64url') };
}

const MENSAJE_SIN_BASE =
  'Las pruebas e2e necesitan DATABASE_URL de una base de pruebas en el entorno. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
const MENSAJE_BASE_DESARROLLO =
  'DATABASE_URL apunta a la base de desarrollo de apps/api/.env y las pruebas e2e nunca deben usarla. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';

function baseDe(url: string): string {
  const direccion = new URL(url);
  const servidor = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(direccion.hostname)
    ? 'localhost'
    : direccion.hostname;
  return `${servidor}:${direccion.port || '5432'}/${direccion.pathname.slice(1)}`;
}

const urlPruebas = process.env.DATABASE_URL;
if (!urlPruebas) {
  throw new Error(MENSAJE_SIN_BASE);
}
const archivoEntorno = resolve(__dirname, '..', '.env');
if (existsSync(archivoEntorno)) {
  const urlDesarrollo = parseEnv(readFileSync(archivoEntorno, 'utf8')).DATABASE_URL;
  if (urlDesarrollo && baseDe(urlDesarrollo) === baseDe(urlPruebas)) {
    throw new Error(MENSAJE_BASE_DESARROLLO);
  }
}

const vapid = clavesVapidDePrueba();
process.env.VAPID_CLAVE_PUBLICA = vapid.publica;
process.env.VAPID_CLAVE_PRIVADA = vapid.privada;
process.env.VAPID_CONTACTO = 'mailto:notificaciones@pruebas.invalid';
process.env.ALMACENAMIENTO_DIRECTORIO ??= mkdtempSync(join(tmpdir(), 'almacenity-e2e-'));
process.env.CONTEXTO_EMPRESA_ESTRICTO ??= 'true';
process.env.EMPRESA_PUBLICA_LOCAL ??= 'principal';
process.env.DOMINIO_PUBLICO = DOMINIO_E2E;
process.env.PLATAFORMA_ORIGEN = ORIGEN_PLATAFORMA_E2E;
process.env.CENTRAL_ORIGEN = ORIGEN_CENTRAL_E2E;
process.env.PURGA_SESIONES_PLATAFORMA = 'desactivada';
process.env.PURGA_LIMITES_PLATAFORMA = 'desactivada';
process.env.SUSPENSION_IMPAGO = 'desactivada';
process.env.AVISOS_VINCULO = 'desactivados';
process.env.AVISOS_SUSCRIPCION = 'desactivados';
process.env.AVISOS_VINCULO_ESPERAS_SEGUNDOS = '60,300,900,3600,21600';
process.env.AVISOS_VINCULO_POR_MINUTO = '1000';
process.env.LIMITES_PLATAFORMA_ALMACEN = 'memoria';
process.env.GOOGLE_CLIENTE_ID = '';
process.env.GOOGLE_CLIENTE_SECRETO = '';
process.env.GOOGLE_RETORNO = '';
process.env.PLATAFORMA_CLAVE_MFA = randomBytes(32).toString('base64');
process.env.CUENTAS_CLAVE_MFA = randomBytes(32).toString('base64');
process.env.RECHAZOS_TELEFONO_CLAVE = randomBytes(32).toString('base64');
process.env.RECHAZOS_TELEFONO_CLAVE_VERSION = '1';
process.env.CUENTAS_TERMINOS_VERSION = TEXTOS_LEGALES_E2E.terminos;
process.env.CUENTAS_TERMINOS_URL = `${ORIGEN_CENTRAL_E2E}/textos-de-prueba/terminos`;
process.env.CUENTAS_AVISO_TRATAMIENTO_VERSION = TEXTOS_LEGALES_E2E.avisoTratamiento;
process.env.CUENTAS_AVISO_TRATAMIENTO_URL = `${ORIGEN_CENTRAL_E2E}/textos-de-prueba/aviso`;

for (const [variable, valor] of Object.entries(LIMITES_DE_PRUEBA)) {
  process.env[variable] ??= valor;
}
