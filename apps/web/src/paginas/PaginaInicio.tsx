import { Heading } from '@astryxdesign/core/Heading';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { TAMANO_ICONO } from '../componentes/iconos';
import { GRUPOS_SECCIONES, seccionesVisibles } from '../rutas/secciones';
import { nombreDelRol } from '../sesion/etiquetasRol';
import { useSesion } from '../sesion/useSesion';

export function PaginaInicio() {
  const { usuario } = useSesion();
  const secciones = usuario ? seccionesVisibles(usuario) : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Heading level={1}>Hola, {usuario?.nombre}</Heading>
        <p className="text-texto-suave">Rol: {usuario ? nombreDelRol(usuario) : ''}</p>
      </div>
      {secciones.length === 0 && (
        <p className="text-texto-suave">
          {usuario?.clase === 'desarrollador'
            ? 'Tu cuenta de desarrollador no tiene acceso a la información comercial de la empresa.'
            : 'Tu rol todavía no tiene funciones asignadas. El Administrador de la empresa puede asignártelas.'}
        </p>
      )}
      {GRUPOS_SECCIONES.map(function (grupo) {
        const delGrupo = secciones.filter(function (seccion) {
          return seccion.grupo === grupo.id;
        });
        if (delGrupo.length === 0) {
          return null;
        }
        return (
          <section
            key={grupo.id}
            aria-labelledby={`inicio-${grupo.id}`}
            className="flex flex-col gap-3"
          >
            <Heading level={2} id={`inicio-${grupo.id}`} className="text-subtitulo">
              {grupo.titulo}
            </Heading>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {delGrupo.map(function (seccion) {
                const Icono = seccion.icono;
                return (
                  <li key={seccion.ruta}>
                    <Link
                      to={seccion.ruta}
                      className="flex h-full min-h-control items-center gap-3 rounded-lg border border-borde bg-superficie p-3 text-cuerpo font-medium text-texto transition-colors hover:border-borde-interactivo hover:bg-realce"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primario-suave text-texto-primario">
                        <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">{seccion.etiqueta}</span>
                      {seccion.Contador && <seccion.Contador />}
                      <ChevronRight
                        size={TAMANO_ICONO.etiqueta}
                        className="shrink-0 text-texto-suave"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
