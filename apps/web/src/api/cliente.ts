import { leerToken } from '../sesion/almacenamiento';

const PREFIJO_API = '/api';
const RUTA_INICIAR_SESION = '/seguridad/iniciar-sesion';
const PREFIJOS_RUTAS_PUBLICAS = ['/catalogo', '/configuracion/publica'];
const ESTADOS_SIN_CONEXION = [502, 503, 504];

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

  constructor(estado: number, mensajes: string[]) {
    super(mensajes.join('. '));
    this.name = 'ErrorApi';
    this.estado = estado;
    this.mensajes = mensajes;
  }
}

export function mensajesDeError(error: unknown): string[] {
  return error instanceof ErrorApi ? error.mensajes : [MENSAJE_SIN_CONEXION];
}

export interface OpcionesSolicitud {
  metodo?: string;
  cuerpo?: unknown;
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

function esFallaDeConexion(respuesta: Response): boolean {
  if (ESTADOS_SIN_CONEXION.includes(respuesta.status)) {
    return true;
  }
  const tipoContenido = respuesta.headers.get('Content-Type') ?? '';
  return respuesta.status >= 500 && !tipoContenido.includes('application/json');
}

function esRutaSinSesion(ruta: string): boolean {
  return (
    ruta === RUTA_INICIAR_SESION ||
    PREFIJOS_RUTAS_PUBLICAS.some(function (prefijo) {
      return ruta.startsWith(prefijo);
    })
  );
}

async function extraerMensajes(respuesta: Response): Promise<string[]> {
  try {
    const cuerpo = (await respuesta.json()) as { message?: string | string[] };
    if (Array.isArray(cuerpo.message)) {
      return cuerpo.message;
    }
    if (typeof cuerpo.message === 'string') {
      return [cuerpo.message];
    }
  } catch {
    return [mensajePorEstado(respuesta.status)];
  }
  return [mensajePorEstado(respuesta.status)];
}

export async function solicitar<T>(ruta: string, opciones: OpcionesSolicitud = {}): Promise<T> {
  const encabezados = new Headers({ Accept: 'application/json' });
  const esFormulario = opciones.cuerpo instanceof FormData;
  if (opciones.cuerpo !== undefined && !esFormulario) {
    encabezados.set('Content-Type', 'application/json');
  }
  const token = leerToken();
  if (token) {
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
    throw new ErrorApi(respuesta.status, await extraerMensajes(respuesta));
  }

  if (respuesta.status === 204) {
    return undefined as T;
  }
  return (await respuesta.json()) as T;
}
