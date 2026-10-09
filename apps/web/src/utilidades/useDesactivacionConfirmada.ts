import { useState } from 'react';

export function useDesactivacionConfirmada(activoInicial: boolean) {
  const [activoGuardado, asignarActivoGuardado] = useState(activoInicial);
  const [activo, asignarActivo] = useState(activoInicial);
  const [confirmando, asignarConfirmando] = useState(false);

  function cambiarActivo(marcado: boolean) {
    asignarActivo(marcado);
    asignarConfirmando(activoGuardado && !marcado);
  }

  function cancelarDesactivacion() {
    asignarActivo(activoGuardado);
    asignarConfirmando(false);
  }

  function reiniciar(valor: boolean) {
    asignarActivoGuardado(valor);
    asignarActivo(valor);
    asignarConfirmando(false);
  }

  return { activo, confirmando, cambiarActivo, cancelarDesactivacion, reiniciar };
}
