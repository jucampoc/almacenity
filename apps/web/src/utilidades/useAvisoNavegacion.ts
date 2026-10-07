import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { EstadoConAviso } from './navegacion';

export function useAvisoNavegacion(): string | null {
  const ubicacion = useLocation();
  const navegar = useNavigate();
  const avisoRecibido = (ubicacion.state as EstadoConAviso | null)?.aviso ?? null;
  const [aviso] = useState(avisoRecibido);

  useEffect(
    function () {
      if (avisoRecibido) {
        navegar(
          { pathname: ubicacion.pathname, search: ubicacion.search },
          { replace: true, state: null },
        );
      }
    },
    [avisoRecibido, navegar, ubicacion.pathname, ubicacion.search],
  );

  return aviso;
}
