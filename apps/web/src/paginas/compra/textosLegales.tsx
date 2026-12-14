import { ExternalLink } from 'lucide-react';
import type { TextoLegal, TextoPromociones } from '@almacenity/tipos';
import { TAMANO_ICONO } from '../../componentes/iconos';

const ETIQUETAS_TEXTOS: Record<TextoLegal['finalidad'], string> = {
  terminos: 'Acepto los términos y condiciones',
  aviso_tratamiento: 'Acepto el aviso de tratamiento de datos personales',
};

const NOMBRES_TEXTOS: Record<TextoLegal['finalidad'], string> = {
  terminos: 'Leer los términos y condiciones',
  aviso_tratamiento: 'Leer el aviso de tratamiento de datos',
};

const CLASES_ENLACE =
  'flex min-h-12 items-center gap-2 text-cuerpo font-semibold text-texto-primario underline';
const CLASES_CASILLA = 'flex min-h-12 items-center gap-2 text-cuerpo text-texto';

interface PropiedadesAceptaciones {
  textos: TextoLegal[];
  aceptados: Record<string, boolean>;
  alCambiar: (aceptados: Record<string, boolean>) => void;
}

export function AceptacionesLegales({ textos, aceptados, alCambiar }: PropiedadesAceptaciones) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-cuerpo font-semibold text-texto">
        Términos y tratamiento de datos
      </legend>
      {textos.map(function (texto) {
        return (
          <div key={texto.finalidad} className="flex flex-col gap-1">
            <a href={texto.url} target="_blank" rel="noreferrer" className={CLASES_ENLACE}>
              <ExternalLink size={TAMANO_ICONO.control} aria-hidden="true" />
              {NOMBRES_TEXTOS[texto.finalidad]}
            </a>
            <label className={CLASES_CASILLA}>
              <input
                type="checkbox"
                name={texto.finalidad}
                required
                checked={aceptados[texto.finalidad] === true}
                onChange={function (evento) {
                  alCambiar({ ...aceptados, [texto.finalidad]: evento.target.checked });
                }}
                className="h-5 w-5 rounded-sm border-borde-interactivo"
              />
              {ETIQUETAS_TEXTOS[texto.finalidad]}
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}

interface PropiedadesPromociones {
  texto: TextoPromociones;
  autorizada: boolean;
  alCambiar: (autorizada: boolean) => void;
}

export function CasillaPromociones({ texto, autorizada, alCambiar }: PropiedadesPromociones) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-2 text-cuerpo font-semibold text-texto">Promociones (opcional)</legend>
      <a href={texto.url} target="_blank" rel="noreferrer" className={CLASES_ENLACE}>
        <ExternalLink size={TAMANO_ICONO.control} aria-hidden="true" />
        Leer la autorización de promociones
      </a>
      <label className={CLASES_CASILLA}>
        <input
          type="checkbox"
          name="promociones"
          checked={autorizada}
          onChange={function (evento) {
            alCambiar(evento.target.checked);
          }}
          className="h-5 w-5 rounded-sm border-borde-interactivo"
        />
        Quiero recibir promociones de esta tienda por correo
      </label>
      <p className="text-cuerpo-pequeno text-texto-suave">
        No es necesario para crear la cuenta ni para comprar. Puedes retirarla cuando quieras.
      </p>
    </fieldset>
  );
}
