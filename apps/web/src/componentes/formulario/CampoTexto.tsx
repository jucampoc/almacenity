import type { InputHTMLAttributes } from 'react';
import { CLASES_CONTROL, CLASES_ETIQUETA } from './estilos';

interface PropiedadesCampoTexto extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  etiqueta: string;
  ayuda?: string;
}

export function CampoTexto({ id, etiqueta, ayuda, ...atributos }: PropiedadesCampoTexto) {
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={CLASES_ETIQUETA}>
        {etiqueta}
      </label>
      <input id={id} aria-describedby={idAyuda} className={CLASES_CONTROL} {...atributos} />
      {ayuda && (
        <p id={idAyuda} className="text-xs text-slate-500">
          {ayuda}
        </p>
      )}
    </div>
  );
}
