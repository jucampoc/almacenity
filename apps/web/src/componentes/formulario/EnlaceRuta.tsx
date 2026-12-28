import { Link, type LinkProps } from 'react-router';

interface PropiedadesEnlaceRuta extends Omit<LinkProps, 'to'> {
  href: string;
  to?: LinkProps['to'];
}

export function EnlaceRuta({ href, to, ...atributos }: PropiedadesEnlaceRuta) {
  return <Link {...atributos} to={to ?? href} />;
}
