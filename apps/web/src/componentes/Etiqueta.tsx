import { Badge } from '@astryxdesign/core/Badge';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { TAMANO_ICONO } from './iconos';

export type VarianteEtiqueta = 'exito' | 'neutra' | 'advertencia' | 'peligro' | 'informacion';

const VARIANTES_BADGE = {
  exito: 'green',
  neutra: 'neutral',
  advertencia: 'orange',
  peligro: 'red',
  informacion: 'blue',
} as const;

interface PropiedadesEtiqueta {
  variante: VarianteEtiqueta;
  icono?: LucideIcon;
  children: ReactNode;
}

export function Etiqueta({ variante, icono: Icono, children }: PropiedadesEtiqueta) {
  return (
    <Badge
      variant={VARIANTES_BADGE[variante]}
      label={children}
      icon={Icono && <Icono size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />}
      className="whitespace-nowrap"
    />
  );
}
