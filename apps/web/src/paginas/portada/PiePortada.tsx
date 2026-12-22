import { Link } from 'react-router';
import { CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { RUTA_PLANES, RUTA_PORTADA } from './sitio';

export function PiePortada() {
  return (
    <footer className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 md:flex-row md:items-center md:justify-between md:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-cuerpo font-semibold text-texto">Almacenity</p>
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
    </footer>
  );
}
