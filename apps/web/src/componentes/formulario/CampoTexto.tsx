import { Field } from '@astryxdesign/core/Field';
import type { InputHTMLAttributes } from 'react';
import { ControlContrasena } from './ControlContrasena';
import { ErrorCampo } from './ErrorCampo';
import { CLASES_CONTROL } from './estilos';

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
    className: `${CLASES_CONTROL} w-full`,
    ...atributos,
  };
  return (
    <Field
      label={etiqueta}
      inputID={id}
      labelID={idEtiqueta}
      description={ayuda}
      descriptionID={idAyuda}
      isDisabled={atributos.disabled}
    >
      {atributos.type === 'password' ? (
        <ControlContrasena {...atributosControl} idEtiqueta={idEtiqueta} />
      ) : (
        <input {...atributosControl} />
      )}
      <ErrorCampo id={`${id}-error`} mensaje={error} />
    </Field>
  );
}
