import { Link, Outlet } from 'react-router';
import type { EstadoInicioSesion } from '../../rutas/navegacion';
import { useSesion } from '../../sesion/useSesion';

const ORIGEN_CATALOGO: EstadoInicioSesion = { origen: '/catalogo' };

function AccesoSesion() {
  const { usuario, cargando } = useSesion();
  if (usuario) {
    return (
      <div className="flex items-center gap-3">
        <span className="hidden text-sm font-medium text-slate-700 sm:inline">
          {usuario.nombre}
        </span>
        <Link
          to="/"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
        >
          Mi panel
        </Link>
      </div>
    );
  }
  if (cargando) {
    return null;
  }
  return (
    <Link
      to="/iniciar-sesion"
      state={ORIGEN_CATALOGO}
      className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-semibold text-white"
    >
      Iniciar sesión
    </Link>
  );
}

export function DisenoCatalogo() {
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <Link to="/catalogo" className="text-xl font-bold text-slate-800">
          Almacenity
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <button
            type="button"
            disabled
            aria-label="Carrito, 0 productos"
            title="Próximamente"
            className="relative rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-60"
          >
            Carrito
            <span
              aria-hidden="true"
              className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-slate-200 px-1.5 text-xs font-semibold text-slate-700"
            >
              0
            </span>
          </button>
          <AccesoSesion />
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  );
}
