import { Link } from 'react-router';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { useSesion } from '../../sesion/useSesion';

export const RUTA_LOGO_MARCA = '/pwa-64x64.png';
const TAMANO_LOGO = 32;

interface PropiedadesMarcaAplicacion {
  className?: string;
  compacta?: boolean;
}

export function MarcaAplicacion({ className = '', compacta = false }: PropiedadesMarcaAplicacion) {
  const { usuario } = useSesion();
  return (
    <Link
      to={usuario ? RUTA_INICIO : '/'}
      aria-label="Almacenity, ir al inicio"
      className={`inline-flex min-h-control items-center gap-2 rounded-sm text-subtitulo text-texto ${className}`}
    >
      <img
        src={RUTA_LOGO_MARCA}
        alt=""
        width={TAMANO_LOGO}
        height={TAMANO_LOGO}
        className="h-8 w-8 shrink-0 rounded-sm"
      />
      <span className={compacta ? 'hidden sm:inline' : undefined}>Almacenity</span>
    </Link>
  );
}
