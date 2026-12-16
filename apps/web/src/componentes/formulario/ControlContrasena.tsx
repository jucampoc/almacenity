import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesControlContrasena extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  idEtiqueta: string;
}

export function ControlContrasena({
  id,
  idEtiqueta,
  className = '',
  ...atributos
}: PropiedadesControlContrasena) {
  const [visible, asignarVisible] = useState(false);
  const Icono = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <input
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...atributos}
        id={id}
        type={visible ? 'text' : 'password'}
        className={`${className} w-full pr-12 [&::-ms-reveal]:hidden`}
      />
      <button
        type="button"
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-controls={id}
        aria-describedby={idEtiqueta}
        disabled={atributos.disabled}
        onClick={function () {
          asignarVisible(!visible);
        }}
        className="absolute top-1/2 right-0 inline-flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-texto-suave hover:text-primario disabled:cursor-not-allowed disabled:text-texto-deshabilitado"
      >
        <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
      </button>
    </div>
  );
}
