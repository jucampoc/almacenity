import { Button } from '@astryxdesign/core/Button';
import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, Ref } from 'react';
import {
  CLASES_BOTON,
  CLASES_BOTON_ICONO,
  TAMANOS_ICONO_BOTON,
  VARIANTES_ASTRYX,
  type TamanoBoton,
  type VarianteBoton,
} from './apariencia';
import { textoDeNodo } from './textoDeNodo';

interface PropiedadesBoton extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  icono?: LucideIcon;
  iconoFinal?: LucideIcon;
  ref?: Ref<HTMLButtonElement>;
}

export function Boton({
  variante = 'secundario',
  tamano = 'md',
  icono: Icono,
  iconoFinal: IconoFinal,
  className = '',
  disabled = false,
  children,
  'aria-label': nombreAccesible,
  ...atributos
}: PropiedadesBoton) {
  const texto = textoDeNodo(children);
  const soloIcono = texto === '';
  const tamanoIcono = TAMANOS_ICONO_BOTON[tamano];
  const nativos = { ...atributos, disabled };
  return (
    <Button
      {...nativos}
      label={nombreAccesible ?? texto}
      variant={VARIANTES_ASTRYX[variante]}
      size={tamano}
      isDisabled={disabled}
      isIconOnly={soloIcono}
      icon={Icono && <Icono size={tamanoIcono} aria-hidden="true" />}
      endContent={IconoFinal && <IconoFinal size={tamanoIcono} aria-hidden="true" />}
      className={`${soloIcono ? CLASES_BOTON_ICONO : CLASES_BOTON} ${className}`}
    >
      {soloIcono ? undefined : children}
    </Button>
  );
}
