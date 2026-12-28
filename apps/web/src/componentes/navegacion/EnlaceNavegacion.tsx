import { TopNavItem } from '@astryxdesign/core/TopNav';
import type { LucideIcon } from 'lucide-react';
import { EnlaceRuta } from '../formulario/EnlaceRuta';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesEnlaceNavegacion {
  destino: string;
  etiqueta: string;
  activo?: boolean;
  icono?: LucideIcon;
  alElegir?: () => void;
  className?: string;
}

export function EnlaceNavegacion({
  destino,
  etiqueta,
  activo = false,
  icono: Icono,
  alElegir,
  className = '',
}: PropiedadesEnlaceNavegacion) {
  return (
    <TopNavItem
      as={destino.startsWith('/') ? EnlaceRuta : undefined}
      href={destino}
      label={etiqueta}
      isSelected={activo}
      icon={Icono && <Icono size={TAMANO_ICONO.etiqueta} aria-hidden="true" />}
      onClick={alElegir}
      className={`min-h-control whitespace-nowrap ${className}`}
    />
  );
}
