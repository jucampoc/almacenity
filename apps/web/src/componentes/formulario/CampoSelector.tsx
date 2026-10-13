import { ChevronDown } from 'lucide-react';
import type { ReactNode, SelectHTMLAttributes } from 'react';
import { TAMANO_ICONO } from '../iconos';
import { CLASES_AYUDA, CLASES_CONTROL, CLASES_ETIQUETA } from './estilos';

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
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={CLASES_ETIQUETA}>
        {etiqueta}
      </label>
      <div className="relative">
        <select
          id={id}
          aria-describedby={idAyuda}
          className={`${CLASES_CONTROL} w-full appearance-none pr-10`}
          {...atributos}
        >
          {children}
        </select>
        <ChevronDown
          size={TAMANO_ICONO.control}
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-texto-suave"
          aria-hidden="true"
        />
      </div>
      {ayuda && (
        <p id={idAyuda} className={CLASES_AYUDA}>
          {ayuda}
        </p>
      )}
    </div>
  );
}
