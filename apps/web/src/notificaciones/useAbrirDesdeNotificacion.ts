import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { rutaDeMensaje } from '../pwa/notificacionesSw';

export function useAbrirDesdeNotificacion(): void {
  const navegar = useNavigate();

  useEffect(
    function () {
      const trabajador = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker;
      if (!trabajador) {
        return;
      }
      function alMensaje(evento: MessageEvent) {
        const ruta = rutaDeMensaje(evento.data);
        if (ruta) {
          navegar(ruta);
        }
      }
      trabajador.addEventListener('message', alMensaje);
      return function () {
        trabajador.removeEventListener('message', alMensaje);
      };
    },
    [navegar],
  );
}
