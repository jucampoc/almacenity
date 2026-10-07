import { Link } from 'react-router';
import { seccionesPorRol } from '../rutas/secciones';
import { ETIQUETAS_ROL } from '../sesion/etiquetasRol';
import { useSesion } from '../sesion/useSesion';

export function PaginaInicio() {
  const { usuario } = useSesion();
  const secciones = usuario ? seccionesPorRol(usuario.rol) : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Hola, {usuario?.nombre}</h1>
        <p className="text-slate-600">Rol: {usuario ? ETIQUETAS_ROL[usuario.rol] : ''}</p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {secciones.map(function (seccion) {
          return (
            <li key={seccion.ruta}>
              <Link
                to={seccion.ruta}
                className="flex h-24 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white p-3 text-center font-medium text-slate-800 shadow-sm hover:border-slate-400"
              >
                {seccion.etiqueta}
                {seccion.Contador && <seccion.Contador />}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
