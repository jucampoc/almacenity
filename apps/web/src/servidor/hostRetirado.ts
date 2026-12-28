import type { Connect, Plugin } from 'vite';

export const HOST_RETIRADO = 'admin.localhost';

const rechazarHostRetirado: Connect.NextHandleFunction = function (
  solicitud,
  respuesta,
  siguiente,
) {
  const host = (solicitud.headers.host ?? '').split(':')[0].toLowerCase();
  if (host !== HOST_RETIRADO) {
    siguiente();
    return;
  }
  respuesta.statusCode = 404;
  respuesta.setHeader('Content-Type', 'text/plain; charset=utf-8');
  respuesta.end('No encontrado');
};

export function pluginHostRetirado(): Plugin {
  return {
    name: 'almacenity-host-retirado',
    configureServer: function (servidor) {
      servidor.middlewares.use(rechazarHostRetirado);
    },
    configurePreviewServer: function (servidor) {
      servidor.middlewares.use(rechazarHostRetirado);
    },
  };
}
