import { CABECERA_EMPRESA_PESTANA, CODIGO_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import { leerEmpresaPestana, leerToken } from '../sesion/almacenamiento';

const PREFIJO_API = '/api';
const RUTAS_DE_ENTRADA = ['/seguridad/iniciar-sesion', '/seguridad/entrada'];
const PREFIJOS_RUTAS_PUBLICAS = [
  '/catalogo',
  '/configuracion/publica',
  '/plataforma/',
  '/seguridad/google/disponibilidad',
  '/seguridad/google/entrada',
  '/seguridad/mfa/ingreso',
  '/seguridad/registro-cliente',
  '/ventas/compra/traspasos',
  '/ventas/compra/variantes',
];

const ESTADOS_DE_PASARELA = [502, 504];

export const MENSAJE_SIN_CONEXION = 'No se pudo conectar con el servidor';
export const MENSAJE_ERROR_INESPERADO = 'Ocurrió un error inesperado. Intenta de nuevo.';

const MENSAJES_POR_ESTADO: Record<number, string> = {
  400: 'La petición no es válida',
  401: 'La sesión no es válida o expiró',
  403: 'No tienes permiso para realizar esta acción',
  404: 'El recurso solicitado no existe',
  409: 'La petición entra en conflicto con el estado actual',
  413: 'La petición es demasiado grande',
  429: 'Demasiados intentos. Intenta de nuevo más tarde.',
};

export function mensajePorEstado(estado: number): string {
  return MENSAJES_POR_ESTADO[estado] ?? MENSAJE_ERROR_INESPERADO;
}

export class ErrorApi extends Error {
  estado: number;
  mensajes: string[];
  datos: unknown;

  constructor(estado: number, mensajes: string[], datos: unknown = null) {
    super(mensajes.join('. '));
    this.name = 'ErrorApi';
    this.estado = estado;
    this.mensajes = mensajes;
    this.datos = datos;
  }
}

export function lineasDeError<T>(
  error: unknown,
  estado: number,
  esLinea: (valor: unknown) => valor is T,
): T[] {
  if (!(error instanceof ErrorApi) || error.estado !== estado) {
    return [];
  }
  const datos = error.datos;
  if (datos === null || typeof datos !== 'object') {
    return [];
  }
  const lineas = (datos as Record<string, unknown>).lineas;
  if (!Array.isArray(lineas) || lineas.length === 0 || !lineas.every(esLinea)) {
    return [];
  }
  return lineas;
}

export function mensajesDeError(error: unknown): string[] {
  return error instanceof ErrorApi ? error.mensajes : [MENSAJE_SIN_CONEXION];
}

export interface OpcionesSolicitud {
  metodo?: string;
  cuerpo?: unknown;
  cabeceras?: Record<string, string>;
  sinSesion?: boolean;
}

let manejadorSesionExpirada: (() => void) | null = null;

export function alSesionExpirada(manejador: () => void): () => void {
  manejadorSesionExpirada = manejador;
  return function () {
    if (manejadorSesionExpirada === manejador) {
      manejadorSesionExpirada = null;
    }
  };
}

let manejadorEmpresaSuspendida: (() => void) | null = null;

export function alEmpresaSuspendida(manejador: () => void): () => void {
  manejadorEmpresaSuspendida = manejador;
  return function () {
    if (manejadorEmpresaSuspendida === manejador) {
      manejadorEmpresaSuspendida = null;
    }
  };
}

export function esErrorEmpresaSuspendida(error: unknown): boolean {
  if (!(error instanceof ErrorApi) || error.estado !== 403) {
    return false;
  }
  const datos = error.datos;
  return (
    datos !== null &&
    typeof datos === 'object' &&
    (datos as Record<string, unknown>).codigo === CODIGO_EMPRESA_SUSPENDIDA
  );
}

function esFallaDeConexion(respuesta: Response): boolean {
  if (ESTADOS_DE_PASARELA.includes(respuesta.status)) {
    return true;
  }
  const tipoContenido = respuesta.headers.get('Content-Type') ?? '';
  return respuesta.status >= 500 && !tipoContenido.includes('application/json');
}

function esRutaSinSesion(ruta: string): boolean {
  return (
    RUTAS_DE_ENTRADA.includes(ruta) ||
    PREFIJOS_RUTAS_PUBLICAS.some(function (prefijo) {
      return ruta.startsWith(prefijo);
    })
  );
}

interface CuerpoError {
  mensajes: string[];
  datos: unknown;
}

function mensajesDelCuerpo(cuerpo: unknown, estado: number): string[] {
  const mensaje =
    cuerpo !== null && typeof cuerpo === 'object'
      ? (cuerpo as Record<string, unknown>).message
      : undefined;
  if (
    Array.isArray(mensaje) &&
    mensaje.every(function (texto) {
      return typeof texto === 'string';
    })
  ) {
    return mensaje;
  }
  if (typeof mensaje === 'string') {
    return [mensaje];
  }
  return [mensajePorEstado(estado)];
}

async function leerCuerpoError(respuesta: Response): Promise<CuerpoError> {
  try {
    const cuerpo: unknown = await respuesta.json();
    return { mensajes: mensajesDelCuerpo(cuerpo, respuesta.status), datos: cuerpo };
  } catch {
    return { mensajes: [mensajePorEstado(respuesta.status)], datos: null };
  }
}

export async function solicitar<T>(ruta: string, opciones: OpcionesSolicitud = {}): Promise<T> {
  const encabezados = new Headers({ Accept: 'application/json' });
  const esFormulario = opciones.cuerpo instanceof FormData;
  if (opciones.cuerpo !== undefined && !esFormulario) {
    encabezados.set('Content-Type', 'application/json');
  }
  const empresa = opciones.sinSesion ? null : leerEmpresaPestana();
  const token = opciones.sinSesion ? null : leerToken();
  for (const [nombre, valor] of Object.entries(opciones.cabeceras ?? {})) {
    encabezados.set(nombre, valor);
  }
  if (empresa) {
    encabezados.set(CABECERA_EMPRESA_PESTANA, empresa);
  } else if (token) {
    encabezados.set('Authorization', `Bearer ${token}`);
  }

  const respuesta = await fetch(`${PREFIJO_API}${ruta}`, {
    method: opciones.metodo ?? 'GET',
    headers: encabezados,
    body: esFormulario
      ? (opciones.cuerpo as FormData)
      : opciones.cuerpo !== undefined
        ? JSON.stringify(opciones.cuerpo)
        : undefined,
  });

  if (!respuesta.ok) {
    if (esFallaDeConexion(respuesta)) {
      throw new ErrorApi(respuesta.status, [MENSAJE_SIN_CONEXION]);
    }
    if (respuesta.status === 401 && !esRutaSinSesion(ruta) && manejadorSesionExpirada) {
      manejadorSesionExpirada();
    }
    const cuerpo = await leerCuerpoError(respuesta);
    const error = new ErrorApi(respuesta.status, cuerpo.mensajes, cuerpo.datos);
    if (
      esErrorEmpresaSuspendida(error) &&
      (token || empresa) &&
      !esRutaSinSesion(ruta) &&
      manejadorEmpresaSuspendida
    ) {
      manejadorEmpresaSuspendida();
    }
    throw error;
  }

  if (respuesta.status === 204) {
    return undefined as T;
  }
  return (await respuesta.json()) as T;
}
