import { useEffect, useState } from 'react';

export function useValorDiferido<T>(valor: T, esperaMs: number): T {
  const [diferido, asignarDiferido] = useState(valor);

  useEffect(
    function () {
      const temporizador = setTimeout(function () {
        asignarDiferido(valor);
      }, esperaMs);
      return function () {
        clearTimeout(temporizador);
      };
    },
    [valor, esperaMs],
  );

  return diferido;
}
