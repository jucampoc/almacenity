import { Link, useLocation } from 'react-router';

export interface EntradaSubmenu {
  clave: string;
  ruta: string;
  etiqueta: string;
}

interface PropiedadesSubmenuSecciones {
  etiqueta: string;
  entradas: EntradaSubmenu[];
  actual: string;
  conservarBusqueda?: boolean;
}

export function SubmenuSecciones({
  etiqueta,
  entradas,
  actual,
  conservarBusqueda = false,
}: PropiedadesSubmenuSecciones) {
  const { search } = useLocation();
  return (
    <nav aria-label={etiqueta} className="min-w-0">
      <ul className="flex gap-2 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-border)]">
        {entradas.map(function (entrada) {
          const activa = entrada.clave === actual;
          return (
            <li key={entrada.clave} className="shrink-0">
              <Link
                to={{ pathname: entrada.ruta, search: conservarBusqueda ? search : '' }}
                aria-current={activa ? 'page' : undefined}
                className={`flex min-h-control items-center border-b-2 px-4 text-cuerpo whitespace-nowrap ${
                  activa
                    ? 'border-primario font-semibold text-texto-primario'
                    : 'border-transparent text-texto-suave hover:text-texto'
                }`}
              >
                {entrada.etiqueta}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
