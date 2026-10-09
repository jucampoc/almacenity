import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { seccionesPorRol, type Seccion } from '../rutas/secciones';
import { ETIQUETAS_ROL } from '../sesion/etiquetasRol';
import { useSesion } from '../sesion/useSesion';

const ID_MENU_MOVIL = 'menu-movil';

interface PropiedadesListaSecciones {
  secciones: Seccion[];
  alElegir?: () => void;
}

function ListaSecciones({ secciones, alElegir }: PropiedadesListaSecciones) {
  return (
    <ul className="flex flex-col gap-1">
      {secciones.map(function (seccion) {
        return (
          <li key={seccion.ruta}>
            <NavLink
              to={seccion.ruta}
              onClick={alElegir}
              className={function ({ isActive }) {
                return isActive
                  ? 'block rounded-lg bg-slate-800 px-3 py-2 font-medium text-white'
                  : 'block rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-100';
              }}
            >
              <span className="flex items-center justify-between">
                {seccion.etiqueta}
                {seccion.Contador && <seccion.Contador />}
              </span>
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}

export function DisenoAplicacion() {
  const { usuario, cerrarSesion } = useSesion();
  const navegar = useNavigate();
  const [menuAbierto, asignarMenuAbierto] = useState(false);
  const secciones = usuario ? seccionesPorRol(usuario.rol) : [];

  function alternarMenu() {
    asignarMenuAbierto(!menuAbierto);
  }

  function cerrarMenu() {
    asignarMenuAbierto(false);
  }

  function salir() {
    cerrarSesion();
    navegar('/iniciar-sesion', { replace: true });
  }

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <button
          type="button"
          onClick={alternarMenu}
          aria-expanded={menuAbierto}
          aria-controls={ID_MENU_MOVIL}
          aria-label="Menú"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 md:hidden"
        >
          ☰
        </button>
        <Link to="/" className="text-xl font-bold text-slate-800">
          Almacenity
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <div className="text-right text-sm leading-tight">
            <p className="font-medium text-slate-800">{usuario?.nombre}</p>
            <p className="text-slate-500">{usuario ? ETIQUETAS_ROL[usuario.rol] : ''}</p>
          </div>
          <button
            type="button"
            onClick={salir}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      <div id={ID_MENU_MOVIL} hidden={!menuAbierto} className="fixed inset-0 z-40 md:hidden">
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={cerrarMenu}
          className="absolute inset-0 bg-black/40"
        />
        <nav
          aria-label="Secciones"
          className="absolute inset-y-0 left-0 w-64 overflow-y-auto bg-white p-4 shadow-lg"
        >
          <ListaSecciones secciones={secciones} alElegir={cerrarMenu} />
        </nav>
      </div>

      <div className="flex">
        <nav
          aria-label="Secciones"
          className="sticky top-[57px] hidden h-[calc(100dvh-57px)] w-60 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-4 md:block"
        >
          <ListaSecciones secciones={secciones} />
        </nav>
        <main className="min-w-0 flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
