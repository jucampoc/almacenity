import { useLayoutEffect } from 'react';
import { useNavigationType } from 'react-router';

export function useInicioDePagina(): void {
  const tipo = useNavigationType();

  useLayoutEffect(
    function () {
      if (tipo !== 'POP') {
        document.documentElement.scrollTop = 0;
      }
    },
    [tipo],
  );
}
