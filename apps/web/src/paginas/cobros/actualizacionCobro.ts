import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { clavesFinanzas, obtenerCobroFactura } from '../../api/finanzas';

export type EstadoActualizacionCobro = 'lista' | 'actualizando' | 'fallida';

export function useActualizacionCobro(numero: number) {
  const clienteConsultas = useQueryClient();
  const bloqueada = useRef(false);
  const enCurso = useRef(false);
  const [estado, asignarEstado] = useState<EstadoActualizacionCobro>('lista');

  function actualizar() {
    if (enCurso.current) {
      return;
    }
    enCurso.current = true;
    bloqueada.current = true;
    asignarEstado('actualizando');
    obtenerCobroFactura(numero).then(
      function (cobro) {
        clienteConsultas.setQueryData(clavesFinanzas.cobroFactura(numero), cobro);
        enCurso.current = false;
        bloqueada.current = false;
        asignarEstado('lista');
      },
      function () {
        enCurso.current = false;
        asignarEstado('fallida');
      },
    );
  }

  return { estado, bloqueada, actualizar };
}
