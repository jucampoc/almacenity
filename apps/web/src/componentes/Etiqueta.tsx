import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { TAMANO_ICONO } from './iconos';

export type VarianteEtiqueta = 'exito' | 'neutra' | 'advertencia' | 'peligro' | 'informacion';

const CLASES_VARIANTE: Record<VarianteEtiqueta, string> = {
  exito: 'bg-exito-suave text-exito-texto',
  neutra: 'bg-borde text-texto',
  advertencia: 'bg-advertencia-suave text-advertencia-texto',
  peligro: 'bg-error-suave text-error-texto',
  informacion: 'bg-informacion-suave text-informacion-texto',
};

interface PropiedadesEtiqueta {
  variante: VarianteEtiqueta;
  icono?: LucideIcon;
  children: ReactNode;
}

export function Etiqueta({ variante, icono: Icono, children }: PropiedadesEtiqueta) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-etiqueta ${CLASES_VARIANTE[variante]}`}
    >
      {Icono && <Icono size={TAMANO_ICONO.etiqueta} aria-hidden="true" />}
      {children}
    </span>
  );
}
