import {
  MAXIMO_DESTINO_ENLACE,
  MAXIMO_ENLACES_BIENVENIDA,
  MAXIMO_TITULO_ENLACE,
  NOMBRES_RED_BIENVENIDA,
  REDES_BIENVENIDA,
  type RedBienvenida,
} from '@almacenity/tipos';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { Boton } from '../formulario/Boton';
import { CampoTexto } from '../formulario/CampoTexto';
import { agregarEnlace, moverEnlace, type EnlaceBorrador } from './borradorBienvenida';
import { IconoRed } from './IconoRed';

const EJEMPLOS: Record<RedBienvenida, string> = {
  whatsapp: '+57 300 123 4567',
  facebook: 'https://facebook.com/tuempresa',
  instagram: 'https://instagram.com/tuempresa',
  tiktok: 'https://tiktok.com/@tuempresa',
  youtube: 'https://youtube.com/@tuempresa',
  otro: 'https://',
};

interface PropiedadesFilaEditable {
  enlace: EnlaceBorrador;
  indice: number;
  total: number;
  alCambiar: (cambios: Partial<EnlaceBorrador>) => void;
  alMover: (paso: -1 | 1) => void;
  alQuitar: () => void;
}

function FilaEditable({
  enlace,
  indice,
  total,
  alCambiar,
  alMover,
  alQuitar,
}: PropiedadesFilaEditable) {
  const nombre = NOMBRES_RED_BIENVENIDA[enlace.red];
  const posicion = `${nombre}, posición ${indice + 1}`;
  const esWhatsapp = enlace.red === 'whatsapp';
  return (
    <li
      aria-label={posicion}
      className="flex flex-col gap-3 rounded-md border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-cuerpo-destacado font-medium text-texto">
          <IconoRed red={enlace.red} />
          {nombre}
        </span>
        <div className="flex gap-1">
          <Boton
            icono={ArrowUp}
            variante="texto"
            aria-label={`Subir ${posicion}`}
            disabled={indice === 0}
            onClick={function () {
              alMover(-1);
            }}
          />
          <Boton
            icono={ArrowDown}
            variante="texto"
            aria-label={`Bajar ${posicion}`}
            disabled={indice === total - 1}
            onClick={function () {
              alMover(1);
            }}
          />
          <Boton
            icono={Trash2}
            variante="texto"
            aria-label={`Quitar ${posicion}`}
            onClick={alQuitar}
          />
        </div>
      </div>
      {enlace.red === 'otro' && (
        <CampoTexto
          id={`titulo-enlace-${enlace.clave}`}
          etiqueta="Nombre del botón"
          required
          maxLength={MAXIMO_TITULO_ENLACE}
          value={enlace.titulo}
          onChange={function (evento) {
            alCambiar({ titulo: evento.target.value });
          }}
        />
      )}
      <CampoTexto
        id={`destino-enlace-${enlace.clave}`}
        etiqueta={esWhatsapp ? 'Número con indicativo del país' : `Dirección de ${nombre}`}
        required
        type={esWhatsapp ? 'tel' : 'text'}
        inputMode={esWhatsapp ? 'tel' : 'url'}
        autoCapitalize="none"
        spellCheck={false}
        maxLength={MAXIMO_DESTINO_ENLACE}
        placeholder={EJEMPLOS[enlace.red]}
        value={enlace.destino}
        onChange={function (evento) {
          alCambiar({ destino: evento.target.value });
        }}
      />
    </li>
  );
}

interface PropiedadesEditorEnlaces {
  enlaces: EnlaceBorrador[];
  alCambiar: (enlaces: EnlaceBorrador[]) => void;
}

export function EditorEnlacesBienvenida({ enlaces, alCambiar }: PropiedadesEditorEnlaces) {
  const lleno = enlaces.length >= MAXIMO_ENLACES_BIENVENIDA;
  return (
    <div className="flex flex-col gap-4">
      {enlaces.length > 0 && (
        <ol aria-label="Enlaces de la página" className="flex flex-col gap-3">
          {enlaces.map(function (enlace, indice) {
            return (
              <FilaEditable
                key={enlace.clave}
                enlace={enlace}
                indice={indice}
                total={enlaces.length}
                alCambiar={function (cambios) {
                  alCambiar(
                    enlaces.map(function (otro) {
                      return otro.clave === enlace.clave ? { ...otro, ...cambios } : otro;
                    }),
                  );
                }}
                alMover={function (paso) {
                  alCambiar(moverEnlace(enlaces, indice, paso));
                }}
                alQuitar={function () {
                  alCambiar(
                    enlaces.filter(function (otro) {
                      return otro.clave !== enlace.clave;
                    }),
                  );
                }}
              />
            );
          })}
        </ol>
      )}
      <div role="group" aria-label="Agregar un enlace" className="flex flex-wrap gap-2">
        {REDES_BIENVENIDA.map(function (red) {
          return (
            <Boton
              key={red}
              disabled={lleno}
              aria-label={`Agregar ${NOMBRES_RED_BIENVENIDA[red]}`}
              onClick={function () {
                alCambiar(agregarEnlace(enlaces, red));
              }}
            >
              <span className="flex items-center gap-2">
                <IconoRed red={red} />
                {NOMBRES_RED_BIENVENIDA[red]}
              </span>
            </Boton>
          );
        })}
      </div>
      <p className="text-cuerpo-pequeno text-texto-suave">
        {enlaces.length} de {MAXIMO_ENLACES_BIENVENIDA} enlaces. Aparecen en este mismo orden.
      </p>
    </div>
  );
}
