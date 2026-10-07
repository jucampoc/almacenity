import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

export function useEstadoNavegacion<T>(leer: (estado: unknown) => T | null): T | null {
  const ubicacion = useLocation();
  const navegar = useNavigate();
  const [valor] = useState(function () {
    return leer(ubicacion.state);
  });
  const hayEstado = ubicacion.state !== null && ubicacion.state !== undefined;

  useEffect(
    function () {
      if (valor !== null && hayEstado) {
        navegar(
          { pathname: ubicacion.pathname, search: ubicacion.search },
          { replace: true, state: null },
        );
      }
    },
    [valor, hayEstado, navegar, ubicacion.pathname, ubicacion.search],
  );

  return valor;
}
