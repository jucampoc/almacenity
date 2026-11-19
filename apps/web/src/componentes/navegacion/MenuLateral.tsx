import { LogOut } from 'lucide-react';
import { NavLink } from 'react-router';
import type { Seccion } from '../../rutas/secciones';
import { CLASES_BOTON_TEXTO } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';
import { MarcaAplicacion } from './MarcaAplicacion';

interface PropiedadesListaSecciones {
  secciones: Seccion[];
  alElegir?: () => void;
}

export function ListaSecciones({ secciones, alElegir }: PropiedadesListaSecciones) {
  return (
    <ul className="flex flex-col gap-1">
      {secciones.map(function (seccion) {
        const Icono = seccion.icono;
        return (
          <li key={seccion.ruta}>
            <NavLink
              to={seccion.ruta}
              onClick={alElegir}
              className={function ({ isActive }) {
                return isActive
                  ? 'flex min-h-12 items-center gap-3 rounded-sm bg-primario-suave px-3 text-cuerpo font-semibold text-on-primario-suave'
                  : 'flex min-h-12 items-center gap-3 rounded-sm px-3 text-cuerpo text-texto hover:bg-fondo';
              }}
            >
              <Icono size={TAMANO_ICONO.nav} className="shrink-0" aria-hidden="true" />
              <span className="flex-1">{seccion.etiqueta}</span>
              {seccion.Contador && <seccion.Contador />}
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}

interface PropiedadesMenuLateral {
  secciones: Seccion[];
  nombre: string;
  rol: string;
  alSalir: () => void;
}

export function MenuLateral({ secciones, nombre, rol, alSalir }: PropiedadesMenuLateral) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-borde bg-superficie lg:flex print:hidden!">
      <div className="px-3 py-2">
        <MarcaAplicacion className="px-2" />
      </div>
      <nav aria-label="Secciones" className="flex-1 overflow-y-auto px-2">
        <ListaSecciones secciones={secciones} />
      </nav>
      <div className="flex flex-col gap-1 border-t border-borde px-5 py-4">
        <p className="text-cuerpo-destacado text-texto">{nombre}</p>
        <p className="text-cuerpo-pequeno text-texto-suave">{rol}</p>
        <button
          type="button"
          onClick={alSalir}
          className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}
        >
          <LogOut size={TAMANO_ICONO.control} aria-hidden="true" />
          Cerrar sesión
        </button>
      </div>
    </aside>
  );
}
