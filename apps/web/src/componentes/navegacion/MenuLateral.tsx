import { Avatar } from '@astryxdesign/core/Avatar';
import { LogOut } from 'lucide-react';
import type { Seccion } from '../../rutas/secciones';
import { Boton } from '../formulario/Boton';
import { ListaSecciones } from './ListaSecciones';
import { MarcaAplicacion } from './MarcaAplicacion';

interface PropiedadesMenuLateral {
  secciones: Seccion[];
  nombre: string;
  rol: string;
  alSalir: () => void;
}

export function MenuLateral({ secciones, nombre, rol, alSalir }: PropiedadesMenuLateral) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-borde bg-superficie lg:flex print:hidden!">
      <div className="px-3 py-3">
        <MarcaAplicacion className="px-2" />
      </div>
      <nav aria-label="Secciones" className="flex-1 overflow-y-auto px-3 pb-4">
        <ListaSecciones secciones={secciones} />
      </nav>
      <div className="flex flex-col gap-2 border-t border-borde p-3">
        <div className="flex min-w-0 items-center gap-2 px-2">
          <span aria-hidden="true" className="shrink-0">
            <Avatar name={nombre} size="sm" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-cuerpo font-medium text-texto">{nombre}</p>
            <p className="truncate text-cuerpo-pequeno text-texto-suave">{rol}</p>
          </div>
        </div>
        <Boton onClick={alSalir} variante="texto" icono={LogOut} className="justify-start">
          Cerrar sesión
        </Boton>
      </div>
    </aside>
  );
}
