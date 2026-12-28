import { waitFor, within } from '@testing-library/react';

const CONTROLES = 'button, a';

function estadosFueraDeControles(contenedor: HTMLElement): HTMLElement[] {
  return within(contenedor)
    .queryAllByRole('status')
    .filter(function (elemento) {
      return elemento.closest(CONTROLES) === null;
    });
}

export function consultarEstado(contenedor: HTMLElement = document.body): HTMLElement | null {
  const estados = estadosFueraDeControles(contenedor);
  if (estados.length > 1) {
    throw new Error(`Hay ${estados.length} elementos con el rol "status" fuera de los controles`);
  }
  return estados[0] ?? null;
}

export function obtenerEstado(contenedor?: HTMLElement): HTMLElement {
  const estado = consultarEstado(contenedor);
  if (!estado) {
    throw new Error('No hay un elemento con el rol "status" fuera de los controles');
  }
  return estado;
}

export function buscarEstado(contenedor?: HTMLElement): Promise<HTMLElement> {
  return waitFor(function () {
    return obtenerEstado(contenedor);
  });
}

export function textoVisible(elemento: Element): string {
  const copia = elemento.cloneNode(true) as Element;
  copia.querySelectorAll('[aria-hidden="true"]').forEach(function (oculto) {
    oculto.remove();
  });
  return copia.textContent;
}

export function varianteDeEtiqueta(elemento: Element): string | null {
  return elemento.closest('.astryx-badge')?.getAttribute('data-variant') ?? null;
}
