import { Link } from 'react-router';

export const RUTA_LOGO_MARCA = '/pwa-64x64.png';
const TAMANO_LOGO = 32;

interface PropiedadesMarcaAplicacion {
  className?: string;
}

export function MarcaAplicacion({ className = '' }: PropiedadesMarcaAplicacion) {
  return (
    <Link
      to="/"
      aria-label="Almacenity, ir al inicio"
      className={`inline-flex min-h-12 items-center gap-2 rounded-sm text-subtitulo text-texto ${className}`}
    >
      <img
        src={RUTA_LOGO_MARCA}
        alt=""
        width={TAMANO_LOGO}
        height={TAMANO_LOGO}
        className="h-8 w-8 shrink-0 rounded-sm"
      />
      <span>Almacenity</span>
    </Link>
  );
}
