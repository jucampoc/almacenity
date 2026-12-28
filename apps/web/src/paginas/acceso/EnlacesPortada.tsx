import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { RUTA_PORTADA } from '../portada/sitio';

export function LogoPortada() {
  return (
    <Link
      to={RUTA_PORTADA}
      aria-label="Almacenity, volver al inicio"
      className="inline-flex self-center rounded-sm"
    >
      <img
        src="/logo-completo.webp"
        alt="Almacenity"
        width={200}
        height={159}
        className="rounded-lg"
      />
    </Link>
  );
}

export function EnlaceVolverInicio() {
  return (
    <div className="flex justify-center">
      <EnlaceBoton to={RUTA_PORTADA} variante="texto" icono={ArrowLeft}>
        Volver al inicio
      </EnlaceBoton>
    </div>
  );
}
