import { CircleAlert } from 'lucide-react';
import type { InputHTMLAttributes } from 'react';
import { TAMANO_ICONO } from '../iconos';
import { CLASES_AYUDA, CLASES_CONTROL, CLASES_ERROR_CAMPO, CLASES_ETIQUETA } from './estilos';
import { ControlContrasena } from './ControlContrasena';

interface PropiedadesCampoTexto extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  etiqueta: string;
  ayuda?: string;
  error?: string;
}

export function CampoTexto({ id, etiqueta, ayuda, error, ...atributos }: PropiedadesCampoTexto) {
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  const idError = error ? `${id}-error` : undefined;
  const descripcion = [idAyuda, idError].filter(Boolean).join(' ') || undefined;
  const idEtiqueta = `${id}-etiqueta`;
  const atributosControl = {
    id,
    'aria-describedby': descripcion,
    'aria-invalid': error ? true : undefined,
    className: CLASES_CONTROL,
    ...atributos,
  };
  return (
    <div className="flex flex-col gap-1">
      <label id={idEtiqueta} htmlFor={id} className={CLASES_ETIQUETA}>
        {etiqueta}
      </label>
      {atributos.type === 'password' ? (
        <ControlContrasena {...atributosControl} idEtiqueta={idEtiqueta} />
      ) : (
        <input {...atributosControl} />
      )}
      {ayuda && (
        <p id={idAyuda} className={CLASES_AYUDA}>
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className={CLASES_ERROR_CAMPO}>
          <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
