import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { analizarClave, type ClaveArchivo } from './claves-archivos';
import type { FirmaArchivos } from './firma-archivos';
import type { ArchivoLeido, LectorArchivos } from './lector-archivos';

export const MENSAJE_ENLACE_ARCHIVO_INVALIDO =
  'El enlace del archivo no es válido o ya venció. Vuelve a abrir la devolución.';
export const MENSAJE_ARCHIVOS_NO_DISPONIBLES =
  'Las fotos no están disponibles en este momento. Intenta de nuevo en unos minutos.';
const PREFIJO_PRIVADOS = 'privados/';
const CACHE_PUBLICO = 'public, max-age=31536000, immutable';
const TIPO_FOTO = 'image/webp';
const PATRON_ETIQUETA = /^(?:W\/)?("[^",]*")$/;

export type ResolverEmpresaDelHost = (host: string) => Promise<number | null>;
export type ComprobarHostCentral = (host: string) => boolean;

function etiquetaConocida(peticion: Request): string | null {
  return PATRON_ETIQUETA.exec(peticion.headers['if-none-match'] ?? '')?.[1] ?? null;
}

export class ServidorArchivos {
  private readonly registro = new Logger('ServidorArchivos');

  constructor(
    private readonly origen: string | LectorArchivos,
    private readonly firma: FirmaArchivos,
    private readonly empresaDelHost: ResolverEmpresaDelHost,
    private readonly esHostCentral: ComprobarHostCentral,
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
    if (analizada.empresaId === null || analizada.tipo === 'logos') {
      this.enviar(analizada.clave, CACHE_PUBLICO, peticion, respuesta, siguiente);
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
    if (this.esHostCentral(peticion.hostname)) {
      this.enviar(analizada.clave, CACHE_PUBLICO, peticion, respuesta, siguiente);
      return;
    }
    const enviar = this.enviar.bind(this);
    this.empresaDelHost(peticion.hostname).then(function (empresaId) {
      if (empresaId === null || empresaId !== analizada.empresaId) {
        siguiente();
        return;
      }
      enviar(analizada.clave, CACHE_PUBLICO, peticion, respuesta, siguiente);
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
    this.enviar(analizada.clave, `private, max-age=${restantes}`, peticion, respuesta, siguiente);
  }

  private enviar(
    clave: string,
    cache: string,
    peticion: Request,
    respuesta: Response,
    siguiente: NextFunction,
  ): void {
    if (typeof this.origen !== 'string') {
      this.enviarDesde(this.origen, clave, cache, peticion, respuesta, siguiente).catch(siguiente);
      return;
    }
    respuesta.sendFile(
      clave,
      {
        root: this.origen,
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

  private async enviarDesde(
    lector: LectorArchivos,
    clave: string,
    cache: string,
    peticion: Request,
    respuesta: Response,
    siguiente: NextFunction,
  ): Promise<void> {
    const etiqueta = etiquetaConocida(peticion);
    let archivo: ArchivoLeido | null;
    try {
      archivo = await lector.leer(clave, {
        soloCabeceras: peticion.method === 'HEAD',
        etiquetaConocida: etiqueta,
      });
    } catch {
      this.registro.warn('No se pudo leer una foto del almacenamiento.');
      respuesta.status(503).set('Cache-Control', 'no-store').json({
        statusCode: 503,
        message: MENSAJE_ARCHIVOS_NO_DISPONIBLES,
        error: 'Service Unavailable',
      });
      return;
    }
    if (!archivo) {
      siguiente();
      return;
    }
    respuesta.set('Cache-Control', cache);
    if (archivo.estado === 'sin_cambios') {
      if (etiqueta) {
        respuesta.set('ETag', etiqueta);
      }
      respuesta.status(304).end();
      return;
    }
    respuesta.status(200).set('Content-Type', TIPO_FOTO);
    if (archivo.etiqueta) {
      respuesta.set('ETag', archivo.etiqueta);
    }
    if (archivo.tamano !== undefined) {
      respuesta.set('Content-Length', String(archivo.tamano));
    }
    if (!archivo.contenido) {
      respuesta.end();
      return;
    }
    try {
      await pipeline(archivo.contenido, respuesta);
    } catch {
      respuesta.destroy();
    }
  }
}
