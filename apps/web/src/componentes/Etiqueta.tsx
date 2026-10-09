import type { ReactNode } from 'react';

export type VarianteEtiqueta = 'exito' | 'neutra' | 'advertencia' | 'peligro';

const CLASES_VARIANTE: Record<VarianteEtiqueta, string> = {
  exito: 'bg-emerald-100 text-emerald-800',
  neutra: 'bg-slate-200 text-slate-700',
  advertencia: 'bg-amber-100 text-amber-800',
  peligro: 'bg-red-100 text-red-800',
};

interface PropiedadesEtiqueta {
  variante: VarianteEtiqueta;
  children: ReactNode;
}

export function Etiqueta({ variante, children }: PropiedadesEtiqueta) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${CLASES_VARIANTE[variante]}`}
    >
      {children}
    </span>
  );
}
