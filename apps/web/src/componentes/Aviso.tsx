import { Banner } from '@astryxdesign/core/Banner';
import type { AriaRole, ReactNode } from 'react';

const ESTADOS_BANNER = {
  informacion: 'info',
  exito: 'success',
  advertencia: 'warning',
  error: 'error',
} as const;

interface PropiedadesAviso {
  variante: keyof typeof ESTADOS_BANNER;
  titulo?: ReactNode;
  id?: string;
  role?: AriaRole;
  className?: string;
  'aria-live'?: 'polite' | 'assertive' | 'off';
  'aria-label'?: string;
  'aria-labelledby'?: string;
  children: ReactNode;
}

export function Aviso({ variante, titulo, children, ...atributos }: PropiedadesAviso) {
  const contenido = <div className="min-w-0 font-normal break-words">{children}</div>;
  return (
    <Banner
      {...atributos}
      status={ESTADOS_BANNER[variante]}
      title={titulo ?? contenido}
      description={titulo ? contenido : undefined}
    />
  );
}
