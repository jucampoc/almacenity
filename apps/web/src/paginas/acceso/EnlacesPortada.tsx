import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { RUTA_PORTADA } from '../portada/sitio';

export function LogoPortada() {
  return (
    <Link
      to={RUTA_PORTADA}
      aria-label="Almacenity, volver al inicio"
      className="inline-flex self-center rounded-sm"
    >
      <img src="/logo-completo.webp" alt="Almacenity" width={200} height={159} />
    </Link>
  );
}

export function EnlaceVolverInicio() {
  return (
    <div className="flex justify-center">
      <Link to={RUTA_PORTADA} className={`${CLASES_BOTON_TEXTO} min-h-12`}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver al inicio
      </Link>
    </div>
  );
}
