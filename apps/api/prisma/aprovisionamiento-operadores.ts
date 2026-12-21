import { argon2, randomBytes } from 'node:crypto';
import type pg from 'pg';
import {
  ErrorCanalCorreo,
  type CanalCorreoOperadores,
} from '../src/plataforma/verificacion-correo/canal-correo';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from '../src/plataforma/verificacion-correo/token-verificacion';
import {
  EntradaCancelada,
  esInteractiva,
  leerSinEco,
  TerminalNoInteractiva,
  type EntradaTerminal,
  type SalidaTerminal,
} from './entrada-sin-eco';
import {
  combinaDominios,
  esPermisoPlataforma,
  mezclaSoporteYEmpresas,
  PERMISOS_PLATAFORMA,
} from '../src/plataforma/permisos/catalogo-permisos-plataforma';

export const VARIABLE_CONEXION_OPERADORES = 'DATABASE_URL_OPERADORES_ADMIN';
export const VARIABLE_ORIGEN_PLATAFORMA = 'PLATAFORMA_ORIGEN';
export const RUTA_VERIFICACION_CORREO = '/verificar-correo';
export const VIGENCIA_TOKEN_VERIFICACION = '24 hours';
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

const COMANDOS = [
  'crear',
  'restablecer',
  'desactivar',
  'reenviar-verificacion',
  'permisos',
] as const;
export type Comando = (typeof COMANDOS)[number];

export interface Solicitud {
  comando: Comando;
  correo: string;
  nombre?: string;
  permisos?: string[];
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
  crearCanal(): CanalCorreoOperadores;
}

export const USO = [
  'Uso:',
  '  npm run operadores:aprovisionar -- crear --correo <correo> --nombre <nombre>',
  '  npm run operadores:aprovisionar -- restablecer --correo <correo>',
  '  npm run operadores:aprovisionar -- desactivar --correo <correo>',
  '  npm run operadores:aprovisionar -- reenviar-verificacion --correo <correo>',
  '  npm run operadores:aprovisionar -- permisos --correo <correo> --permisos <permisos separados por comas | ninguno>',
  `Usa solo ${VARIABLE_CONEXION_OPERADORES}. La contraseña se pide sin eco en la terminal.`,
  `Crear y reenviar envían el enlace al origen central; ${VARIABLE_ORIGEN_PLATAFORMA} queda como compatibilidad si CENTRAL_ORIGEN no está definido.`,
].join('\n');

export class ErrorAprovisionamiento extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorAprovisionamiento';
  }
}

const OPCIONES_POR_COMANDO: Record<Comando, string[]> = {
  crear: ['--correo', '--nombre'],
  restablecer: ['--correo'],
  desactivar: ['--correo'],
  'reenviar-verificacion': ['--correo'],
  permisos: ['--correo', '--permisos'],
};

export function analizarPermisos(valor: string): string[] {
  const texto = valor.trim();
  if (texto === 'ninguno') {
    return [];
  }
  const permisos = [
    ...new Set(
      texto.split(',').map(function (parte) {
        return parte.trim();
      }),
    ),
  ];
  const desconocidos = permisos.filter(function (permiso) {
    return !esPermisoPlataforma(permiso);
  });
  if (texto === '' || desconocidos.length > 0) {
    throw new ErrorAprovisionamiento(
      `Permisos no reconocidos. Usa "ninguno" o una lista separada por comas de: ${PERMISOS_PLATAFORMA.join(', ')}.`,
    );
  }
  if (permisos.includes('plataforma.desarrollador') && permisos.length > 1) {
    throw new ErrorAprovisionamiento(
      'El permiso de desarrollador concede acceso total y debe asignarse por separado.',
    );
  }
  if (combinaDominios(permisos)) {
    throw new ErrorAprovisionamiento(
      'La verificación de dominios es una función separada: usa un operador sin ningún otro permiso.',
    );
  }
  if (mezclaSoporteYEmpresas(permisos)) {
    throw new ErrorAprovisionamiento(
      'El soporte central de reclamos es una función separada: usa un operador sin permisos de empresas.',
    );
  }
  return permisos.sort();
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
    const permitidas = OPCIONES_POR_COMANDO[comando as Comando];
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
  if (comando === 'permisos') {
    if (opciones['--permisos'] === undefined) {
      throw new ErrorAprovisionamiento(`Falta --permisos.\n${USO}`);
    }
    solicitud.permisos = analizarPermisos(opciones['--permisos']);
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

async function enTransaccion<T>(
  conexion: Pick<ConexionOperadores, 'query'>,
  operacion: () => Promise<T>,
): Promise<T> {
  await conexion.query('BEGIN', []);
  try {
    const resultado = await operacion();
    await conexion.query('COMMIT', []);
    return resultado;
  } catch (error) {
    await conexion.query('ROLLBACK', []).catch(function () {
      return undefined;
    });
    throw error;
  }
}

async function insertarToken(
  conexion: Pick<ConexionOperadores, 'query'>,
  operadorId: number,
  tokenHash: string,
): Promise<void> {
  await conexion.query(
    `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
     VALUES ($1, $2, now() + $3::interval)`,
    [operadorId, tokenHash, VIGENCIA_TOKEN_VERIFICACION],
  );
}

export async function crearOperador(
  conexion: Pick<ConexionOperadores, 'query'>,
  datos: { nombre: string; correo: string; contrasenaHash: string; tokenHash: string },
): Promise<OperadorCreado> {
  try {
    return await enTransaccion(conexion, async function () {
      const { rows } = await conexion.query<{ id: number }>(
        `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
         VALUES ($1, $2, $3, now())
         RETURNING id`,
        [datos.nombre, datos.correo, datos.contrasenaHash],
      );
      await insertarToken(conexion, rows[0].id, datos.tokenHash);
      return { id: rows[0].id };
    });
  } catch (error) {
    if ((error as { constraint?: unknown }).constraint === 'operadores_plataforma_correo_key') {
      throw new ErrorAprovisionamiento('Ya existe un operador con ese correo. No se cambió nada.');
    }
    throw error;
  }
}

export async function emitirTokenDeReenvio(
  conexion: Pick<ConexionOperadores, 'query'>,
  datos: { correo: string; tokenHash: string },
): Promise<OperadorCreado> {
  return enTransaccion(conexion, async function () {
    const { rows } = await conexion.query<{ id: number; activo: boolean; verificado: boolean }>(
      `SELECT id, activo, correo_verificado_en IS NOT NULL AS "verificado"
       FROM operadores_plataforma WHERE correo = $1
       FOR UPDATE`,
      [datos.correo],
    );
    if (rows.length === 0) {
      throw new ErrorAprovisionamiento(OPERADOR_NO_ENCONTRADO);
    }
    const [operador] = rows;
    if (!operador.activo) {
      throw new ErrorAprovisionamiento(
        'El operador está desactivado: no se envía verificación. No se cambió nada.',
      );
    }
    if (operador.verificado) {
      throw new ErrorAprovisionamiento(
        'El correo del operador ya está verificado: no se envía verificación. No se cambió nada.',
      );
    }
    await conexion.query(
      `UPDATE verificaciones_correo_operador SET revocado_en = now()
       WHERE operador_id = $1 AND usado_en IS NULL AND revocado_en IS NULL`,
      [operador.id],
    );
    await insertarToken(conexion, operador.id, datos.tokenHash);
    return { id: operador.id };
  });
}

export function validarOrigenPlataforma(origen: string | undefined): string {
  const mensaje = `Define CENTRAL_ORIGEN o ${VARIABLE_ORIGEN_PLATAFORMA} con el origen único de Almacenity, sin ruta, consulta ni credenciales.`;
  if (!origen || !URL.canParse(origen)) {
    throw new ErrorAprovisionamiento(mensaje);
  }
  const url = new URL(origen);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    origen.includes('?') ||
    origen.includes('#')
  ) {
    throw new ErrorAprovisionamiento(mensaje);
  }
  return url.origin;
}

export function enlaceDeVerificacion(origen: string, token: string): string {
  return `${origen}${RUTA_VERIFICACION_CORREO}#token=${token}`;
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

export async function asignarPermisos(
  conexion: Pick<ConexionOperadores, 'query'>,
  datos: { correo: string; permisos: string[] },
): Promise<{ id: number }> {
  const { rows } = await conexion.query<{ id: number }>(
    `UPDATE operadores_plataforma SET permisos = $2::text[], actualizado_en = now()
     WHERE correo = $1
     RETURNING id`,
    [datos.correo, datos.permisos],
  );
  if (rows.length === 0) {
    throw new ErrorAprovisionamiento(OPERADOR_NO_ENCONTRADO);
  }
  return rows[0];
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
    error instanceof TerminalNoInteractiva ||
    error instanceof ErrorCanalCorreo
  ) {
    return error.message;
  }
  const codigo = (error as { code?: unknown } | null)?.code;
  return typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)
    ? `No se pudo completar la operación (código ${codigo}).`
    : 'No se pudo completar la operación.';
}

const CODIGO_CANAL_SEGURO = /^(\d{3}|conexión cerrada|tiempo agotado)$/;

function motivoDeEnvioFallido(error: unknown): string {
  return error instanceof ErrorCanalCorreo &&
    error.codigo !== undefined &&
    CODIGO_CANAL_SEGURO.test(error.codigo)
    ? ` Código: ${error.codigo}.`
    : '';
}

async function enviarVerificacion(
  canal: CanalCorreoOperadores,
  correo: string,
  enlace: string,
): Promise<string | undefined> {
  try {
    await canal.enviarVerificacion({ destinatario: correo, enlace });
    return undefined;
  } catch (error) {
    return motivoDeEnvioFallido(error);
  }
}

interface Resultado {
  salida: string;
  error?: string;
}

async function aplicar(
  conexion: ConexionOperadores,
  solicitud: Solicitud,
  contrasenaHash: string | undefined,
  verificacion: { canal: CanalCorreoOperadores; origen: string } | undefined,
): Promise<Resultado> {
  if (solicitud.comando === 'crear' || solicitud.comando === 'reenviar-verificacion') {
    const { canal, origen } = verificacion as { canal: CanalCorreoOperadores; origen: string };
    const token = generarTokenVerificacion();
    const tokenHash = calcularHashToken(token);
    const operador =
      solicitud.comando === 'crear'
        ? await crearOperador(conexion, {
            nombre: solicitud.nombre as string,
            correo: solicitud.correo,
            contrasenaHash: contrasenaHash as string,
            tokenHash,
          })
        : await emitirTokenDeReenvio(conexion, { correo: solicitud.correo, tokenHash });
    const fallo = await enviarVerificacion(
      canal,
      solicitud.correo,
      enlaceDeVerificacion(origen, token),
    );
    if (solicitud.comando === 'crear') {
      return fallo === undefined
        ? {
            salida: `Operador #${operador.id} creado con el correo ${solicitud.correo}, pendiente de verificar. Se envió el correo de verificación.`,
          }
        : {
            salida: `Operador #${operador.id} creado, pendiente de verificar.`,
            error: `No se pudo enviar el correo de verificación.${fallo} Reenvíalo con el comando reenviar-verificacion.`,
          };
    }
    return fallo === undefined
      ? {
          salida: `Se reenvió el correo de verificación del operador #${operador.id}. El enlace anterior quedó revocado.`,
        }
      : {
          salida: `Se revocó el enlace anterior del operador #${operador.id}, que sigue pendiente de verificar.`,
          error: `No se pudo enviar el correo de verificación.${fallo} Vuelve a ejecutar reenviar-verificacion.`,
        };
  }
  if (solicitud.comando === 'restablecer') {
    const cambio = await restablecerContrasena(conexion, {
      correo: solicitud.correo,
      contrasenaHash: contrasenaHash as string,
    });
    return {
      salida: `Contraseña del operador #${cambio.id} restablecida. Versión de credencial ${cambio.version}: sus sesiones anteriores quedan invalidadas.`,
    };
  }
  if (solicitud.comando === 'permisos') {
    const permisos = solicitud.permisos as string[];
    const operador = await asignarPermisos(conexion, { correo: solicitud.correo, permisos });
    return {
      salida:
        permisos.length === 0
          ? `El operador #${operador.id} quedó sin permisos de plataforma.`
          : `Permisos del operador #${operador.id}: ${permisos.join(', ')}.`,
    };
  }
  const cambio = await desactivarOperador(conexion, { correo: solicitud.correo });
  return {
    salida: cambio.yaInactivo
      ? `El operador #${cambio.id} ya estaba desactivado. No se cambió nada.`
      : `Operador #${cambio.id} desactivado. Versión de credencial ${cambio.version}: sus sesiones anteriores quedan invalidadas.`,
  };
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
    const verificacion =
      solicitud.comando === 'crear' || solicitud.comando === 'reenviar-verificacion'
        ? {
            origen: validarOrigenPlataforma(
              entorno.variables['CENTRAL_ORIGEN'] ??
                entorno.variables[VARIABLE_ORIGEN_PLATAFORMA],
            ),
            canal: entorno.crearCanal(),
          }
        : undefined;
    const contrasenaHash =
      solicitud.comando === 'crear' || solicitud.comando === 'restablecer'
        ? await hashearContrasena(await pedirContrasenaNueva(entorno.entrada, entorno.salida))
        : undefined;
    conexion = await entorno.conectar(url);
    const resultado = await aplicar(conexion, solicitud, contrasenaHash, verificacion);
    entorno.salida.write(`${resultado.salida}\n`);
    if (resultado.error !== undefined) {
      entorno.errores.write(`${resultado.error}\n`);
      return SALIDA_ERROR;
    }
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
