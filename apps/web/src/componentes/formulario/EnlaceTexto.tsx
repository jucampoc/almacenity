import { Link as EnlaceAstryx } from '@astryxdesign/core/Link';
import type { LucideIcon } from 'lucide-react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { createPath, type LinkProps } from 'react-router';
import { TAMANO_ICONO } from '../iconos';
import { EnlaceRuta } from './EnlaceRuta';

interface PropiedadesComunes {
  subrayado?: boolean;
  icono?: LucideIcon;
  iconoFinal?: LucideIcon;
  children: ReactNode;
}

type PropiedadesEnlaceTexto = PropiedadesComunes &
  (
    | (Omit<LinkProps, 'children'> & { href?: undefined })
    | (Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & {
        href: string;
        to?: undefined;
      })
  );

export function EnlaceTexto({
  to,
  href,
  subrayado = false,
  icono: Icono,
  iconoFinal: IconoFinal,
  children,
  ...atributos
}: PropiedadesEnlaceTexto) {
  const conIcono = Icono !== undefined || IconoFinal !== undefined;
  const destino = to === undefined ? { href } : { ...destinoDeRuta(to), as: EnlaceRuta };
  return (
    <EnlaceAstryx {...(atributos as object)} {...destino} type="inherit" hasUnderline={subrayado}>
      {conIcono ? (
        <span className="inline-flex items-center gap-1">
          {Icono && <Icono size={TAMANO_ICONO.etiqueta} aria-hidden="true" className="shrink-0" />}
          {children}
          {IconoFinal && (
            <IconoFinal size={TAMANO_ICONO.etiqueta} aria-hidden="true" className="shrink-0" />
          )}
        </span>
      ) : (
        children
      )}
    </EnlaceAstryx>
  );
}

function destinoDeRuta(to: LinkProps['to']): object {
  return { to, href: typeof to === 'string' ? to : createPath(to) };
}
