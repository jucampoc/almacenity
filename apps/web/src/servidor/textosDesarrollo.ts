import type { Plugin } from 'vite';

export const RUTA_TEXTOS_DESARROLLO = '/textos-de-desarrollo';

const TITULOS: Record<string, string> = {
  terminos: 'Términos (datos de desarrollo)',
  'aviso-tratamiento': 'Aviso de tratamiento de datos (datos de desarrollo)',
};

export function paginaDeDesarrollo(nombre: string): string | null {
  const titulo = Object.hasOwn(TITULOS, nombre) ? TITULOS[nombre] : null;
  if (!titulo) {
    return null;
  }
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex" />
    <title>${titulo}</title>
  </head>
  <body>
    <h1>${titulo}</h1>
    <p><strong>DATO DE DESARROLLO: este no es un texto legal.</strong></p>
    <p>Solo existe para probar las aceptaciones en un entorno local con cuentas ficticias. No tiene validez y no reemplaza los textos que requieren revisión jurídica.</p>
  </body>
</html>
`;
}

export function pluginTextosDesarrollo(): Plugin {
  return {
    name: 'almacenity-textos-desarrollo',
    apply: 'serve',
    configureServer: function (servidor) {
      servidor.middlewares.use(RUTA_TEXTOS_DESARROLLO, function (solicitud, respuesta, siguiente) {
        const nombre = (solicitud.url ?? '').split('?')[0].replace(/^\//, '');
        const pagina = paginaDeDesarrollo(nombre);
        if (!pagina) {
          siguiente();
          return;
        }
        respuesta.setHeader('Content-Type', 'text/html; charset=utf-8');
        respuesta.end(pagina);
      });
    },
  };
}
