import type { ReactNode, SelectHTMLAttributes } from 'react';
import { CLASES_CONTROL, CLASES_ETIQUETA } from './estilos';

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
      <select id={id} aria-describedby={idAyuda} className={CLASES_CONTROL} {...atributos}>
        {children}
      </select>
      {ayuda && (
        <p id={idAyuda} className="text-xs text-slate-500">
          {ayuda}
        </p>
      )}
    </div>
  );
}
