import { Children, isValidElement, type ReactNode } from 'react';

interface PropiedadesVisibles {
  'aria-hidden'?: boolean | 'true' | 'false';
  children?: ReactNode;
}

export function textoDeNodo(nodo: ReactNode): string {
  return Children.toArray(nodo)
    .map(function (hijo) {
      if (typeof hijo === 'string' || typeof hijo === 'number') {
        return String(hijo);
      }
      if (!isValidElement<PropiedadesVisibles>(hijo)) {
        return '';
      }
      const oculto = hijo.props['aria-hidden'];
      return oculto === true || oculto === 'true' ? '' : textoDeNodo(hijo.props.children);
    })
    .join('');
}
