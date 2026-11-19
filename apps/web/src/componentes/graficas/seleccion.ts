import { useRef, useState, type KeyboardEvent } from 'react';

export interface DetalleDato {
  etiqueta: string;
  valor: string;
}

const TECLAS_SIGUIENTE = ['ArrowRight', 'ArrowDown'];
const TECLAS_ANTERIOR = ['ArrowLeft', 'ArrowUp'];

export function useSeleccionGrafica(claves: string[]) {
  const [seleccionada, asignarSeleccionada] = useState<string | null>(null);
  const [enVista, asignarEnVista] = useState<string | null>(null);
  const botones = useRef<(HTMLButtonElement | null)[]>([]);
  const fijada = seleccionada !== null && claves.includes(seleccionada) ? seleccionada : null;
  const vista = enVista !== null && claves.includes(enVista) ? enVista : null;
  const activa = vista ?? fijada;
  const tabulable = activa === null ? 0 : claves.indexOf(activa);

  function enfocar(indice: number) {
    const destino = Math.max(0, Math.min(claves.length - 1, indice));
    botones.current[destino]?.focus();
  }

  function alternar(clave: string) {
    if (fijada === clave) {
      asignarSeleccionada(null);
      asignarEnVista(null);
    } else {
      asignarSeleccionada(clave);
    }
  }

  function cerrar() {
    const indice = fijada === null ? -1 : claves.indexOf(fijada);
    if (indice >= 0) {
      botones.current[indice]?.focus();
    }
    asignarSeleccionada(null);
    asignarEnVista(null);
  }

  function alTeclear(evento: KeyboardEvent<HTMLButtonElement>, indice: number) {
    if (TECLAS_SIGUIENTE.includes(evento.key)) {
      enfocar(indice + 1);
    } else if (TECLAS_ANTERIOR.includes(evento.key)) {
      enfocar(indice - 1);
    } else if (evento.key === 'Home') {
      enfocar(0);
    } else if (evento.key === 'End') {
      enfocar(claves.length - 1);
    } else if (evento.key === 'Escape') {
      asignarSeleccionada(null);
      asignarEnVista(null);
    } else {
      return;
    }
    evento.preventDefault();
  }

  function registrar(indice: number) {
    return function (boton: HTMLButtonElement | null) {
      botones.current[indice] = boton;
    };
  }

  function propiedadesBoton(clave: string, indice: number) {
    return {
      type: 'button' as const,
      ref: registrar(indice),
      tabIndex: indice === tabulable ? 0 : -1,
      'aria-pressed': fijada === clave,
      'data-activo': activa === clave ? 'true' : undefined,
      onMouseEnter: function () {
        asignarEnVista(clave);
      },
      onFocus: function () {
        asignarEnVista(clave);
      },
      onBlur: function () {
        asignarEnVista(null);
      },
      onClick: function () {
        alternar(clave);
      },
      onKeyDown: function (evento: KeyboardEvent<HTMLButtonElement>) {
        alTeclear(evento, indice);
      },
    };
  }

  return {
    activa,
    fijada,
    cerrar,
    salir: function () {
      asignarEnVista(null);
    },
    propiedadesBoton,
  };
}

export const CLASE_TRANSICION_SELECCION =
  'transition-opacity duration-150 motion-reduce:transition-none';
