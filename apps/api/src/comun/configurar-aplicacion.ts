import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { leerProxiesConfiables } from './configuracion/proxies-confiables';

export const PREFIJO_API = 'api';

export const OPCIONES_HELMET: Parameters<typeof helmet>[0] = {
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'same-origin' },
};

export function configurarAplicacion(app: NestExpressApplication): void {
  const configuracion = app.get(ConfigService);
  app.disable('x-powered-by');
  app.set('trust proxy', leerProxiesConfiables(configuracion));
  app.use(helmet(OPCIONES_HELMET));
  app.setGlobalPrefix(PREFIJO_API);
}
