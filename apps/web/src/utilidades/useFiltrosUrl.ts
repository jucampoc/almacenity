import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

const ESPERA_BUSQUEDA_MS = 300;
const PARAMETRO_BUSQUEDA = 'busqueda';

export function useFiltrosUrl() {
  const [parametros, asignarParametros] = useSearchParams();
  const busqueda = parametros.get(PARAMETRO_BUSQUEDA) ?? '';
  const [textoBusqueda, asignarTextoBusqueda] = useState(busqueda);

  const actualizarParametro = useCallback(
    function (nombre: string, valor: string) {
      asignarParametros(
        function (anteriores) {
          const siguientes = new URLSearchParams(anteriores);
          if (valor) {
            siguientes.set(nombre, valor);
          } else {
            siguientes.delete(nombre);
          }
          return siguientes;
        },
        { replace: true },
      );
    },
    [asignarParametros],
  );

  const quitarParametros = useCallback(
    function (nombres: string[]) {
      asignarParametros(
        function (anteriores) {
          const siguientes = new URLSearchParams(anteriores);
          for (const nombre of nombres) {
            siguientes.delete(nombre);
          }
          return siguientes;
        },
        { replace: true },
      );
    },
    [asignarParametros],
  );

  useEffect(
    function () {
      const texto = textoBusqueda.trim();
      if (texto === busqueda) {
        return;
      }
      const temporizador = setTimeout(function () {
        actualizarParametro(PARAMETRO_BUSQUEDA, texto);
      }, ESPERA_BUSQUEDA_MS);
      return function () {
        clearTimeout(temporizador);
      };
    },
    [textoBusqueda, busqueda, actualizarParametro],
  );

  return {
    parametros,
    busqueda,
    textoBusqueda,
    asignarTextoBusqueda,
    actualizarParametro,
    quitarParametros,
  };
}
