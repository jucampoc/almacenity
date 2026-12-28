import { Button } from '@astryxdesign/core/Button';
import type { LucideIcon } from 'lucide-react';
import { createPath, type LinkProps } from 'react-router';
import {
  CLASES_BOTON,
  CLASES_BOTON_ICONO,
  TAMANOS_ICONO_BOTON,
  VARIANTES_ASTRYX,
  type TamanoBoton,
  type VarianteBoton,
} from './apariencia';
import { EnlaceRuta } from './EnlaceRuta';
import { textoDeNodo } from './textoDeNodo';

interface PropiedadesEnlaceBoton extends LinkProps {
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  icono?: LucideIcon;
  iconoFinal?: LucideIcon;
}

export function EnlaceBoton({
  to,
  variante = 'secundario',
  tamano = 'md',
  icono: Icono,
  iconoFinal: IconoFinal,
  className = '',
  children,
  'aria-label': nombreAccesible,
  ...atributos
}: PropiedadesEnlaceBoton) {
  const texto = textoDeNodo(children);
  const soloIcono = texto === '';
  const tamanoIcono = TAMANOS_ICONO_BOTON[tamano];
  const propiedades = { ...atributos, to };
  return (
    <Button
      {...(propiedades as object)}
      as={EnlaceRuta}
      href={typeof to === 'string' ? to : createPath(to)}
      label={nombreAccesible ?? texto}
      variant={VARIANTES_ASTRYX[variante]}
      size={tamano}
      isIconOnly={soloIcono}
      icon={Icono && <Icono size={tamanoIcono} aria-hidden="true" />}
      endContent={IconoFinal && <IconoFinal size={tamanoIcono} aria-hidden="true" />}
      className={`${soloIcono ? CLASES_BOTON_ICONO : CLASES_BOTON} ${className}`}
    >
      {soloIcono ? undefined : children}
    </Button>
  );
}
