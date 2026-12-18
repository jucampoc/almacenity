import { Link } from 'react-router';
import { TAMANO_ICONO } from '../componentes/iconos';
import { seccionesVisibles } from '../rutas/secciones';
import { nombreDelRol } from '../sesion/etiquetasRol';
import { useSesion } from '../sesion/useSesion';

export function PaginaInicio() {
  const { usuario } = useSesion();
  const secciones = usuario ? seccionesVisibles(usuario) : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-titulo text-texto">Hola, {usuario?.nombre}</h1>
        <p className="text-texto-suave">Rol: {usuario ? nombreDelRol(usuario) : ''}</p>
      </div>
      {secciones.length === 0 && (
        <p className="text-texto-suave">
          {usuario?.clase === 'desarrollador'
            ? 'Tu cuenta de desarrollador no tiene acceso a la información comercial de la empresa.'
            : 'Tu rol todavía no tiene funciones asignadas. El Administrador de la empresa puede asignártelas.'}
        </p>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {secciones.map(function (seccion) {
          const Icono = seccion.icono;
          return (
            <li key={seccion.ruta}>
              <Link
                to={seccion.ruta}
                className="relative flex h-28 flex-col items-center justify-center gap-2 rounded-lg border border-borde bg-superficie p-3 text-center text-cuerpo-destacado text-texto hover:border-borde-interactivo"
              >
                <Icono size={TAMANO_ICONO.nav} className="text-texto-primario" aria-hidden="true" />
                {seccion.etiqueta}
                {seccion.Contador && (
                  <span className="absolute top-2 right-2">
                    <seccion.Contador />
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
