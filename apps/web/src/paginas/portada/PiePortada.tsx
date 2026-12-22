import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import { CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { RUTA_LOGO_MARCA } from '../../componentes/navegacion/MarcaAplicacion';
import { PERFIL_PROFESIONAL } from './contenido';
import { RUTA_PLANES, RUTA_PORTADA } from './sitio';

export function PiePortada() {
  return (
    <footer className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 md:px-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-2 text-cuerpo font-semibold text-texto">
            <img
              src={RUTA_LOGO_MARCA}
              alt=""
              width={24}
              height={24}
              className="h-6 w-6 shrink-0 rounded-sm"
            />
            Almacenity
          </p>
          <p className="text-cuerpo-pequeno text-texto-suave">
            Sistema web de inventario, pedidos y cobros para bodegas.
          </p>
        </div>
        <nav aria-label="Páginas públicas" className="-mx-2 flex flex-wrap gap-2">
          <Link to={RUTA_PORTADA} className={`${CLASES_BOTON_TEXTO} min-h-12`}>
            Qué es Almacenity
          </Link>
          <Link to={RUTA_PLANES} className={`${CLASES_BOTON_TEXTO} min-h-12`}>
            Planes
          </Link>
        </nav>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 border-t border-borde pt-4">
        <p className="text-cuerpo text-texto">{PERFIL_PROFESIONAL.nombre}</p>
        <a
          href={PERFIL_PROFESIONAL.linkedin}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`LinkedIn de ${PERFIL_PROFESIONAL.nombre} (se abre en una pestaña nueva)`}
          className={`${CLASES_BOTON_TEXTO} min-h-12`}
        >
          LinkedIn
          <ExternalLink size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
        </a>
      </div>
    </footer>
  );
}
