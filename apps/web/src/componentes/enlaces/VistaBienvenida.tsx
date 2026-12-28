import type { PaginaBienvenidaPublica } from '@almacenity/tipos';
import { Heading } from '@astryxdesign/core/Heading';
import { Store } from 'lucide-react';
import type { ReactNode } from 'react';
import { colorDeTexto } from '../../utilidades/contraste';
import { TAMANO_ICONO } from '../iconos';
import { IconoRed } from './IconoRed';

const CLASES_ENLACE =
  'flex min-h-12 w-full items-center gap-3 rounded-lg px-4 py-3 text-cuerpo-destacado font-semibold break-words outline-offset-2 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-current';

interface PropiedadesBotonBienvenida {
  href: string;
  externo?: boolean;
  icono: ReactNode;
  fondo: string;
  texto: string;
  children: ReactNode;
}

function BotonBienvenida({
  href,
  externo = false,
  icono,
  fondo,
  texto,
  children,
}: PropiedadesBotonBienvenida) {
  return (
    <a
      href={href}
      target={externo ? '_blank' : undefined}
      rel={externo ? 'noopener noreferrer' : undefined}
      className={CLASES_ENLACE}
      style={{ backgroundColor: fondo, color: texto, outlineColor: fondo }}
    >
      {icono}
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </a>
  );
}

interface PropiedadesVistaBienvenida {
  pagina: PaginaBienvenidaPublica;
  className?: string;
}

export function VistaBienvenida({ pagina, className = '' }: PropiedadesVistaBienvenida) {
  const contraste = colorDeTexto(pagina.color);
  return (
    <div
      className={`flex flex-col items-center px-4 py-12 ${className}`}
      style={{ backgroundColor: pagina.color, color: contraste }}
    >
      <div className="flex w-full max-w-md flex-col items-center gap-8">
        <header className="flex w-full flex-col items-center gap-4 text-center">
          {pagina.logoUrl && (
            <img
              src={pagina.logoUrl}
              alt={`Logo de ${pagina.nombre}`}
              className="size-32 rounded-lg bg-blanco object-contain p-2"
            />
          )}
          <Heading level={1} color="inherit" className="max-w-full break-words">
            {pagina.nombre}
          </Heading>
        </header>
        <ul className="flex w-full flex-col gap-3">
          {pagina.mostrarCatalogo && (
            <li>
              <BotonBienvenida
                href="/catalogo"
                icono={
                  <Store size={TAMANO_ICONO.control} className="shrink-0" aria-hidden="true" />
                }
                fondo={contraste}
                texto={pagina.color}
              >
                Ver el catálogo
              </BotonBienvenida>
            </li>
          )}
          {pagina.enlaces.map(function (enlace, indice) {
            return (
              <li key={`${indice}-${enlace.url}`}>
                <BotonBienvenida
                  href={enlace.url}
                  externo
                  icono={<IconoRed red={enlace.red} />}
                  fondo={contraste}
                  texto={pagina.color}
                >
                  {enlace.titulo}
                </BotonBienvenida>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
