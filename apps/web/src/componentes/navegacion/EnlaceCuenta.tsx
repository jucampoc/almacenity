import { Avatar } from '@astryxdesign/core/Avatar';
import { ChevronRight } from 'lucide-react';
import { NavLink } from 'react-router';
import { RUTA_MI_CUENTA } from '../../rutas/navegacion';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesEnlaceCuenta {
  nombre: string;
  rol: string;
  compacto?: boolean;
}

export function EnlaceCuenta({ nombre, rol, compacto = false }: PropiedadesEnlaceCuenta) {
  return (
    <NavLink
      to={RUTA_MI_CUENTA}
      aria-label={`Mi cuenta: ${nombre}, ${rol}`}
      className={function ({ isActive }) {
        return `flex min-h-12 min-w-0 items-center gap-2 rounded-md px-2 py-1 transition-colors hover:bg-realce ${isActive ? 'bg-realce' : ''}`;
      }}
    >
      <span aria-hidden="true" className="shrink-0">
        <Avatar name={nombre} size="sm" />
      </span>
      <span className={`min-w-0 flex-1 flex-col ${compacto ? 'hidden sm:flex' : 'flex'}`}>
        <span className="truncate text-cuerpo font-medium text-texto">{nombre}</span>
        <span className="truncate text-cuerpo-pequeno text-texto-suave">{rol}</span>
      </span>
      {!compacto && (
        <ChevronRight
          size={TAMANO_ICONO.etiqueta}
          className="shrink-0 text-texto-suave"
          aria-hidden="true"
        />
      )}
    </NavLink>
  );
}
