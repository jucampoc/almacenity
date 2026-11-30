import type { NextFunction, Request, Response } from 'express';
import { analizarClave, type ClaveArchivo } from './claves-archivos';
import type { FirmaArchivos } from './firma-archivos';

export const MENSAJE_ENLACE_ARCHIVO_INVALIDO =
  'El enlace del archivo no es válido o ya venció. Vuelve a abrir la devolución.';
const PREFIJO_PRIVADOS = 'privados/';
const CACHE_PUBLICO = 'public, max-age=31536000, immutable';

export type ResolverEmpresaDelHost = (host: string) => Promise<number | null>;

export class ServidorArchivos {
  constructor(
    private readonly directorio: string,
    private readonly firma: FirmaArchivos,
    private readonly empresaDelHost: ResolverEmpresaDelHost,
  ) {}

  manejar(peticion: Request, respuesta: Response, siguiente: NextFunction): void {
    if (peticion.method !== 'GET' && peticion.method !== 'HEAD') {
      siguiente();
      return;
    }
    const ruta = peticion.path.slice(1);
    if (ruta.startsWith(PREFIJO_PRIVADOS)) {
      this.servirPrivado(ruta.slice(PREFIJO_PRIVADOS.length), peticion, respuesta, siguiente);
      return;
    }
    const analizada = analizarClave(ruta);
    if (!analizada) {
      siguiente();
      return;
    }
    if (analizada.empresaId === null) {
      this.enviar(analizada.clave, CACHE_PUBLICO, respuesta, siguiente);
      return;
    }
    if (analizada.tipo !== 'productos') {
      siguiente();
      return;
    }
    this.servirDeEmpresa(analizada, peticion, respuesta, siguiente);
  }

  private servirDeEmpresa(
    analizada: ClaveArchivo,
    peticion: Request,
    respuesta: Response,
    siguiente: NextFunction,
  ): void {
    const enviar = this.enviar.bind(this);
    this.empresaDelHost(peticion.hostname).then(function (empresaId) {
      if (empresaId === null || empresaId !== analizada.empresaId) {
        siguiente();
        return;
      }
      enviar(analizada.clave, CACHE_PUBLICO, respuesta, siguiente);
    }, siguiente);
  }

  private servirPrivado(
    clave: string,
    peticion: Request,
    respuesta: Response,
    siguiente: NextFunction,
  ): void {
    const analizada = analizarClave(clave);
    if (!analizada || analizada.empresaId === null || analizada.tipo !== 'devoluciones') {
      siguiente();
      return;
    }
    const restantes = this.firma.segundosRestantes(
      analizada.clave,
      peticion.query.expira,
      peticion.query.firma,
    );
    if (restantes === null) {
      respuesta.status(403).json({
        statusCode: 403,
        message: MENSAJE_ENLACE_ARCHIVO_INVALIDO,
        error: 'Forbidden',
      });
      return;
    }
    this.enviar(analizada.clave, `private, max-age=${restantes}`, respuesta, siguiente);
  }

  private enviar(clave: string, cache: string, respuesta: Response, siguiente: NextFunction): void {
    respuesta.sendFile(
      clave,
      {
        root: this.directorio,
        dotfiles: 'deny',
        cacheControl: false,
        headers: { 'Cache-Control': cache },
      },
      function (error?: Error & { status?: number }) {
        if (!error || respuesta.headersSent) {
          return;
        }
        if (error.status === 404) {
          siguiente();
          return;
        }
        siguiente(error);
      },
    );
  }
}
