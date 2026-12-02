import { argon2, randomBytes } from 'node:crypto';
import type pg from 'pg';
import {
  EntradaCancelada,
  esInteractiva,
  leerSinEco,
  TerminalNoInteractiva,
  type EntradaTerminal,
  type SalidaTerminal,
} from './entrada-sin-eco';

export const VARIABLE_CONEXION_OPERADORES = 'DATABASE_URL_OPERADORES_ADMIN';
export const SALIDA_CORRECTA = 0;
export const SALIDA_ERROR = 1;
export const LONGITUD_MINIMA_CONTRASENA = 15;
export const LONGITUD_MAXIMA_CONTRASENA = 128;
export const LONGITUD_MAXIMA_NOMBRE = 80;
export const PARAMETROS_ARGON2 = {
  memoria: 19456,
  pasadas: 2,
  paralelismo: 1,
  longitudSal: 16,
  longitudHash: 32,
} as const;

export const CONTRASENAS_COMUNES: readonly string[] = [
  '111111111111111',
  '123123123123123',
  '123456789012345',
  '1234567890123456',
  '12345678901234567890',
  '123456789123456789',
  '987654321987654321',
  '000000000000000',
  '0123456789012345',
  '1q2w3e4r5t6y7u8i',
  '1q2w3e4r5t6y7u8i9o0p',
  '1qaz2wsx3edc4rfv',
  '1qaz2wsx3edc4rfv5tgb',
  'zaq12wsxcde34rfv',
  'qazwsxedcrfvtgbyhn',
  'qwertyuiopasdfgh',
  'qwertyuiopasdfghjkl',
  'qwertyuiopasdfghjklzxcvbnm',
  'qwertyqwertyqwerty',
  'asdfghjklasdfghjkl',
  'abcdefghijklmnop',
  'abcdefghijklmnopqrstuvwxyz',
  'abc123abc123abc123',
  'passwordpassword',
  'password12345678',
  'password123456789',
  'passwordpassword123',
  'iloveyouiloveyou',
  'iloveyou123456789',
  'administrator123',
  'administrador123',
  'administrador12345',
  'contrasena123456',
  'contraseña123456',
  'contrasenacontrasena',
  'contraseñacontraseña',
  'micontrasenasegura',
  'micontraseñasegura',
  'teamoteamoteamo',
  'bienvenido123456',
  'bienvenidobienvenido',
  'colombia12345678',
  'colombiacolombia',
  'almacenity123456',
  'almacenityalmacenity',
  'almacenityadmin123',
  'correcthorsebatterystaple',
  'thequickbrownfoxjumpsoverthelazydog',
  'letmeinletmeinletmein',
  'welcomewelcome123',
];

const COMANDOS = ['crear', 'restablecer', 'desactivar'] as const;
export type Comando = (typeof COMANDOS)[number];

export interface Solicitud {
  comando: Comando;
  correo: string;
  nombre?: string;
}

export interface ConexionOperadores {
  query<F extends pg.QueryResultRow>(texto: string, valores: unknown[]): Promise<pg.QueryResult<F>>;
  end(): Promise<void>;
}

export interface EntornoCli {
  argumentos: string[];
  variables: Record<string, string | undefined>;
  entrada: EntradaTerminal;
  salida: SalidaTerminal;
  errores: { write(texto: string): unknown };
  conectar(url: string): Promise<ConexionOperadores>;
}

export const USO = [
  'Uso:',
  '  npm run operadores:aprovisionar -- crear --correo <correo> --nombre <nombre>',
  '  npm run operadores:aprovisionar -- restablecer --correo <correo>',
  '  npm run operadores:aprovisionar -- desactivar --correo <correo>',
  `Usa solo ${VARIABLE_CONEXION_OPERADORES}. La contraseña se pide sin eco en la terminal.`,
].join('\n');

export class ErrorAprovisionamiento extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorAprovisionamiento';
  }
}

const OPCIONES_DE_CONTRASENA = /contrase|clave|password|passwd|secret/i;
const PATRON_CORREO = /^[^@\s]+@[^@\s]+$/;

export function analizarArgumentos(argumentos: string[]): Solicitud {
  const [comando, ...resto] = argumentos;
  if (!COMANDOS.includes(comando as Comando)) {
    throw new ErrorAprovisionamiento(`Comando no reconocido.\n${USO}`);
  }
  const opciones: Record<string, string> = {};
  for (let indice = 0; indice < resto.length; indice += 2) {
    const nombre = resto[indice];
    if (OPCIONES_DE_CONTRASENA.test(nombre)) {
      throw new ErrorAprovisionamiento(
        'La contraseña nunca se pasa como argumento: el comando la pide sin eco en la terminal.',
      );
    }
    const permitidas = comando === 'crear' ? ['--correo', '--nombre'] : ['--correo'];
    if (!permitidas.includes(nombre) || nombre in opciones) {
      throw new ErrorAprovisionamiento(`Opción no reconocida o repetida.\n${USO}`);
    }
    const valor = resto[indice + 1];
    if (valor === undefined) {
      throw new ErrorAprovisionamiento(`Falta el valor de ${nombre}.\n${USO}`);
    }
    opciones[nombre] = valor;
  }
  if (opciones['--correo'] === undefined) {
    throw new ErrorAprovisionamiento(`Falta --correo.\n${USO}`);
  }
  const solicitud: Solicitud = {
    comando: comando as Comando,
    correo: normalizarCorreo(opciones['--correo']),
  };
  if (comando === 'crear') {
    if (opciones['--nombre'] === undefined) {
      throw new ErrorAprovisionamiento(`Falta --nombre.\n${USO}`);
    }
    solicitud.nombre = normalizarNombre(opciones['--nombre']);
  }
  return solicitud;
}

export function normalizarCorreo(correo: string): string {
  const normalizado = correo.normalize('NFC').trim().toLowerCase();
  const longitud = [...normalizado].length;
  if (longitud < 3 || longitud > 254 || !PATRON_CORREO.test(normalizado)) {
    throw new ErrorAprovisionamiento(
      'El correo no es válido: debe tener una sola @, sin espacios, y medir de 3 a 254 caracteres.',
    );
  }
  return normalizado;
}

export function normalizarNombre(nombre: string): string {
  const normalizado = nombre.normalize('NFC').trim();
  const longitud = [...normalizado].length;
  if (longitud < 1 || longitud > LONGITUD_MAXIMA_NOMBRE) {
    throw new ErrorAprovisionamiento(
      `El nombre debe medir de 1 a ${LONGITUD_MAXIMA_NOMBRE} caracteres.`,
    );
  }
  return normalizado;
}

export function normalizarContrasena(contrasena: string): string {
  return contrasena.normalize('NFKC');
}

function formaComparable(texto: string): string {
  return texto.toLowerCase().replace(/\s+/g, '');
}

const COMUNES = new Set(CONTRASENAS_COMUNES.map(formaComparable));

export function validarContrasena(contrasena: string): void {
  const normalizada = normalizarContrasena(contrasena);
  const longitud = [...normalizada].length;
  if (longitud < LONGITUD_MINIMA_CONTRASENA) {
    throw new ErrorAprovisionamiento(
      `La contraseña debe tener al menos ${LONGITUD_MINIMA_CONTRASENA} caracteres. Puedes usar una frase.`,
    );
  }
  if (longitud > LONGITUD_MAXIMA_CONTRASENA) {
    throw new ErrorAprovisionamiento(
      `La contraseña puede tener como máximo ${LONGITUD_MAXIMA_CONTRASENA} caracteres.`,
    );
  }
  const comparable = formaComparable(normalizada);
  if (COMUNES.has(comparable) || new Set(comparable).size === 1) {
    throw new ErrorAprovisionamiento(
      'Esa contraseña es común o conocida por filtraciones. Elige otra frase.',
    );
  }
}

function base64SinRelleno(datos: Buffer): string {
  return datos.toString('base64').replace(/=+$/, '');
}

export function derivarArgon2id(contrasena: string, sal: Buffer): Promise<Buffer> {
  return new Promise(function (resolver, rechazar) {
    argon2(
      'argon2id',
      {
        message: normalizarContrasena(contrasena),
        nonce: sal,
        parallelism: PARAMETROS_ARGON2.paralelismo,
        tagLength: PARAMETROS_ARGON2.longitudHash,
        memory: PARAMETROS_ARGON2.memoria,
        passes: PARAMETROS_ARGON2.pasadas,
      },
      function (error, derivada) {
        if (error) {
          rechazar(new ErrorAprovisionamiento('No se pudo calcular el hash de la contraseña.'));
          return;
        }
        resolver(derivada);
      },
    );
  });
}

export async function hashearContrasena(contrasena: string): Promise<string> {
  const sal = randomBytes(PARAMETROS_ARGON2.longitudSal);
  const derivada = await derivarArgon2id(contrasena, sal);
  const { memoria, pasadas, paralelismo } = PARAMETROS_ARGON2;
  return `$argon2id$v=19$m=${memoria},t=${pasadas},p=${paralelismo}$${base64SinRelleno(sal)}$${base64SinRelleno(derivada)}`;
}

export interface OperadorCreado {
  id: number;
}

export interface CambioDeCredencial {
  id: number;
  version: number;
  yaInactivo?: boolean;
}

const OPERADOR_NO_ENCONTRADO = 'No existe un operador con ese correo.';

export async function crearOperador(
  conexion: Pick<ConexionOperadores, 'query'>,
  datos: { nombre: string; correo: string; contrasenaHash: string },
): Promise<OperadorCreado> {
  try {
    const { rows } = await conexion.query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
       VALUES ($1, $2, $3, now())
       RETURNING id`,
      [datos.nombre, datos.correo, datos.contrasenaHash],
    );
    return { id: rows[0].id };
  } catch (error) {
    if ((error as { code?: unknown }).code === '23505') {
      throw new ErrorAprovisionamiento('Ya existe un operador con ese correo. No se cambió nada.');
    }
    throw error;
  }
}

export async function restablecerContrasena(
  conexion: Pick<ConexionOperadores, 'query'>,
  datos: { correo: string; contrasenaHash: string },
): Promise<CambioDeCredencial> {
  const { rows } = await conexion.query<CambioDeCredencial>(
    `UPDATE operadores_plataforma
     SET contrasena_hash = $2, version_credencial = version_credencial + 1, actualizado_en = now()
     WHERE correo = $1
     RETURNING id, version_credencial AS "version"`,
    [datos.correo, datos.contrasenaHash],
  );
  if (rows.length === 0) {
    throw new ErrorAprovisionamiento(OPERADOR_NO_ENCONTRADO);
  }
  return rows[0];
}

export async function desactivarOperador(
  conexion: Pick<ConexionOperadores, 'query'>,
  datos: { correo: string },
): Promise<CambioDeCredencial> {
  const { rows } = await conexion.query<CambioDeCredencial>(
    `UPDATE operadores_plataforma
     SET activo = false, version_credencial = version_credencial + 1, actualizado_en = now()
     WHERE correo = $1 AND activo
     RETURNING id, version_credencial AS "version"`,
    [datos.correo],
  );
  if (rows.length > 0) {
    return rows[0];
  }
  const existente = await conexion.query<CambioDeCredencial>(
    `SELECT id, version_credencial AS "version" FROM operadores_plataforma WHERE correo = $1`,
    [datos.correo],
  );
  if (existente.rows.length === 0) {
    throw new ErrorAprovisionamiento(OPERADOR_NO_ENCONTRADO);
  }
  return { ...existente.rows[0], yaInactivo: true };
}

async function pedirContrasenaNueva(
  entrada: EntradaTerminal,
  salida: SalidaTerminal,
): Promise<string> {
  const contrasena = await leerSinEco(entrada, salida, 'Contraseña nueva: ');
  const confirmacion = await leerSinEco(entrada, salida, 'Repite la contraseña: ');
  if (contrasena !== confirmacion) {
    throw new ErrorAprovisionamiento('Las contraseñas no coinciden. No se cambió nada.');
  }
  validarContrasena(contrasena);
  return contrasena;
}

function mensajeDeError(error: unknown): string {
  if (
    error instanceof ErrorAprovisionamiento ||
    error instanceof EntradaCancelada ||
    error instanceof TerminalNoInteractiva
  ) {
    return error.message;
  }
  const codigo = (error as { code?: unknown } | null)?.code;
  return typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)
    ? `No se pudo completar la operación (código ${codigo}).`
    : 'No se pudo completar la operación.';
}

async function aplicar(
  conexion: ConexionOperadores,
  solicitud: Solicitud,
  contrasenaHash: string | undefined,
): Promise<string> {
  if (solicitud.comando === 'crear') {
    const creado = await crearOperador(conexion, {
      nombre: solicitud.nombre as string,
      correo: solicitud.correo,
      contrasenaHash: contrasenaHash as string,
    });
    return `Operador #${creado.id} creado con el correo ${solicitud.correo}, pendiente de verificar.`;
  }
  if (solicitud.comando === 'restablecer') {
    const cambio = await restablecerContrasena(conexion, {
      correo: solicitud.correo,
      contrasenaHash: contrasenaHash as string,
    });
    return `Contraseña del operador #${cambio.id} restablecida. Versión de credencial ${cambio.version}: sus sesiones anteriores quedan invalidadas.`;
  }
  const cambio = await desactivarOperador(conexion, { correo: solicitud.correo });
  return cambio.yaInactivo
    ? `El operador #${cambio.id} ya estaba desactivado. No se cambió nada.`
    : `Operador #${cambio.id} desactivado. Versión de credencial ${cambio.version}: sus sesiones anteriores quedan invalidadas.`;
}

export async function ejecutarCli(entorno: EntornoCli): Promise<number> {
  let conexion: ConexionOperadores | undefined;
  try {
    const solicitud = analizarArgumentos(entorno.argumentos);
    if (!esInteractiva(entorno.entrada, entorno.salida)) {
      throw new TerminalNoInteractiva();
    }
    const url = entorno.variables[VARIABLE_CONEXION_OPERADORES];
    if (!url) {
      throw new ErrorAprovisionamiento(
        `Define ${VARIABLE_CONEXION_OPERADORES} con la credencial de aprovisionamiento de operadores. Este comando no usa DATABASE_URL, DATABASE_URL_MIGRACIONES ni DATABASE_URL_PLATAFORMA.`,
      );
    }
    if (!URL.canParse(url)) {
      throw new ErrorAprovisionamiento(
        `${VARIABLE_CONEXION_OPERADORES} no es una URL de conexión válida.`,
      );
    }
    const contrasenaHash =
      solicitud.comando === 'desactivar'
        ? undefined
        : await hashearContrasena(await pedirContrasenaNueva(entorno.entrada, entorno.salida));
    conexion = await entorno.conectar(url);
    entorno.salida.write(`${await aplicar(conexion, solicitud, contrasenaHash)}\n`);
    return SALIDA_CORRECTA;
  } catch (error) {
    entorno.errores.write(`${mensajeDeError(error)}\n`);
    return SALIDA_ERROR;
  } finally {
    await conexion?.end().catch(function () {
      return undefined;
    });
  }
}
