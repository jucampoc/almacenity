import { useEffect } from 'react';

export const NOMBRE_APLICACION = 'Almacenity';

export function useTituloDocumento(titulo: string | null): void {
  useEffect(
    function () {
      if (titulo === null) {
        return;
      }
      const anterior = document.title;
      document.title = `${titulo} · ${NOMBRE_APLICACION}`;
      return function () {
        document.title = anterior;
      };
    },
    [titulo],
  );
}
