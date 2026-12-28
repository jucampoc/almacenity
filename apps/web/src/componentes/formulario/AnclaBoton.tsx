import { Button } from '@astryxdesign/core/Button';
import type { LucideIcon } from 'lucide-react';
import type { AnchorHTMLAttributes } from 'react';
import {
  CLASES_BOTON,
  TAMANOS_ICONO_BOTON,
  VARIANTES_ASTRYX,
  type TamanoBoton,
  type VarianteBoton,
} from './apariencia';
import { textoDeNodo } from './textoDeNodo';

interface PropiedadesAnclaBoton extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  icono?: LucideIcon;
}

export function AnclaBoton({
  href,
  variante = 'secundario',
  tamano = 'md',
  icono: Icono,
  className = '',
  children,
  'aria-label': nombreAccesible,
  ...atributos
}: PropiedadesAnclaBoton) {
  return (
    <Button
      {...(atributos as object)}
      as="a"
      href={href}
      label={nombreAccesible ?? textoDeNodo(children)}
      variant={VARIANTES_ASTRYX[variante]}
      size={tamano}
      icon={Icono && <Icono size={TAMANOS_ICONO_BOTON[tamano]} aria-hidden="true" />}
      className={`${CLASES_BOTON} ${className}`}
    >
      {children}
    </Button>
  );
}
