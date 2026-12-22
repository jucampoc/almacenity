import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { PREFIJO_API } from '../configurar-aplicacion';

const DIRECTORIO_WEB = resolve(__dirname, '..', '..', '..', '..', 'web', 'dist');
const PAGINA_WEB = 'index.html';
const DIRECTORIO_CON_HUELLA = join(DIRECTORIO_WEB, 'assets') + sep;
const CACHE_CON_HUELLA = 'public, max-age=31536000, immutable';
const CACHE_REVALIDADO = 'no-cache';
const POLITICA_WEB =
  "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const RUTA_API = `/${PREFIJO_API}`;
const PATRON_ARCHIVO = /\/\.|\.[^/]*$/;
export const MENSAJE_WEB_SIN_COMPILAR = `No se encontró la web compilada en ${DIRECTORIO_WEB}. Compila desde la raíz del repositorio con "npm run build" antes de iniciar en producción.`;

function esRutaDeApi(ruta: string): boolean {
  const normalizada = ruta.toLowerCase();
  return normalizada === RUTA_API || normalizada.startsWith(`${RUTA_API}/`);
}

export function servirWeb(app: NestExpressApplication): void {
  if (app.get(ConfigService).get<string>('NODE_ENV') !== 'production') {
    return;
  }
  if (!existsSync(join(DIRECTORIO_WEB, PAGINA_WEB))) {
    throw new Error(MENSAJE_WEB_SIN_COMPILAR);
  }
  const archivos = express.static(DIRECTORIO_WEB, {
    index: false,
    redirect: false,
    cacheControl: false,
    setHeaders: function (respuesta, ruta) {
      respuesta.setHeader('Content-Security-Policy', POLITICA_WEB);
      respuesta.setHeader(
        'Cache-Control',
        ruta.startsWith(DIRECTORIO_CON_HUELLA) ? CACHE_CON_HUELLA : CACHE_REVALIDADO,
      );
    },
  });

  app.use(function (peticion: Request, respuesta: Response, siguiente: NextFunction) {
    const esLectura = peticion.method === 'GET' || peticion.method === 'HEAD';
    if (!esLectura || esRutaDeApi(peticion.path)) {
      siguiente();
      return;
    }
    archivos(peticion, respuesta, function (error?: unknown) {
      if (error || PATRON_ARCHIVO.test(peticion.path)) {
        siguiente(error);
        return;
      }
      respuesta.sendFile(
        PAGINA_WEB,
        {
          root: DIRECTORIO_WEB,
          cacheControl: false,
          headers: {
            'Cache-Control': CACHE_REVALIDADO,
            'Content-Security-Policy': POLITICA_WEB,
          },
        },
        function (fallo?: Error) {
          if (fallo && !respuesta.headersSent) {
            siguiente(fallo);
          }
        },
      );
    });
  });
}
