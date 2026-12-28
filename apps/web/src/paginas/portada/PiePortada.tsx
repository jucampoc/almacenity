import { AnclaBoton } from '../../componentes/formulario/AnclaBoton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { RUTA_LOGO_MARCA } from '../../componentes/navegacion/MarcaAplicacion';
import { PERFIL_PROFESIONAL } from './contenido';
import { RUTA_PLANES, RUTA_PORTADA } from './sitio';

export function PiePortada() {
  return (
    <footer className="border-t border-borde bg-superficie">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-8 pb-4 md:px-6">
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
            <EnlaceBoton to={RUTA_PORTADA} variante="texto">
              Qué es Almacenity
            </EnlaceBoton>
            <EnlaceBoton to={RUTA_PLANES} variante="texto">
              Planes
            </EnlaceBoton>
          </nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 border-t border-borde pt-4">
          <p className="text-cuerpo text-texto">{PERFIL_PROFESIONAL.nombre}</p>
          <AnclaBoton
            href={PERFIL_PROFESIONAL.linkedin}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ver perfil en LinkedIn de ${PERFIL_PROFESIONAL.nombre} (se abre en una pestaña nueva)`}
            variante="texto"
            className="-mx-3"
          >
            <img
              src="/linkedin.png"
              alt=""
              width={28}
              height={24}
              className="h-6 w-7 shrink-0 object-contain"
            />
            Ver perfil en LinkedIn
          </AnclaBoton>
        </div>
      </div>
    </footer>
  );
}
