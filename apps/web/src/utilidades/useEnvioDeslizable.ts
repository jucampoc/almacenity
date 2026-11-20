import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';

interface OpcionesEnvioDeslizable<TDatos, TVariables> {
  enviar: (variables: TVariables) => Promise<TDatos>;
  alCompletar?: (datos: TDatos, variables: TVariables) => void | Promise<void>;
  alFallar?: (error: Error, variables: TVariables) => void | Promise<void>;
}

export function useEnvioDeslizable<TDatos, TVariables = void>({
  enviar,
  alCompletar,
  alFallar,
}: OpcionesEnvioDeslizable<TDatos, TVariables>) {
  const [intentos, asignarIntentos] = useState(0);
  const enviando = useRef(false);
  const mutacion = useMutation({
    mutationFn: function (variables: TVariables) {
      return enviar(variables);
    },
    onSuccess: function (datos, variables) {
      return alCompletar?.(datos, variables);
    },
    onError: function (error, variables) {
      asignarIntentos(function (anteriores) {
        return anteriores + 1;
      });
      return alFallar?.(error, variables);
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  function ejecutar(variables: TVariables) {
    if (enviando.current) {
      return;
    }
    enviando.current = true;
    mutacion.mutate(variables);
  }

  return { mutacion, ejecutar, intentos };
}
