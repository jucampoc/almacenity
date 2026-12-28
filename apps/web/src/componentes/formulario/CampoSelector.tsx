import { Field } from '@astryxdesign/core/Field';
import { ChevronDown } from 'lucide-react';
import type { ReactNode, SelectHTMLAttributes } from 'react';
import { TAMANO_ICONO } from '../iconos';
import { CLASES_CONTROL } from './estilos';

interface PropiedadesCampoSelector extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  etiqueta: string;
  ayuda?: string;
  children: ReactNode;
}

export function CampoSelector({
  id,
  etiqueta,
  ayuda,
  children,
  ...atributos
}: PropiedadesCampoSelector) {
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  return (
    <Field
      label={etiqueta}
      inputID={id}
      description={ayuda}
      descriptionID={idAyuda}
      isDisabled={atributos.disabled}
    >
      <div className="relative">
        <select
          id={id}
          aria-describedby={idAyuda}
          className={`${CLASES_CONTROL} w-full appearance-none pr-8`}
          {...atributos}
        >
          {children}
        </select>
        <ChevronDown
          size={TAMANO_ICONO.etiqueta}
          className="pointer-events-none absolute top-1/2 right-2 z-1 -translate-y-1/2 text-texto-suave"
          aria-hidden="true"
        />
      </div>
    </Field>
  );
}
