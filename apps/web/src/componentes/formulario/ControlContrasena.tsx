import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';
import { Boton } from './Boton';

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
  return (
    <div className="relative">
      <input
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...atributos}
        id={id}
        type={visible ? 'text' : 'password'}
        className={`${className} w-full pr-control [&::-ms-reveal]:hidden`}
      />
      <Boton
        variante="texto"
        icono={visible ? EyeOff : Eye}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-controls={id}
        aria-describedby={idEtiqueta}
        disabled={atributos.disabled}
        onClick={function () {
          asignarVisible(!visible);
        }}
        className="absolute top-1/2 right-0 z-2 -translate-y-1/2"
      />
    </div>
  );
}
