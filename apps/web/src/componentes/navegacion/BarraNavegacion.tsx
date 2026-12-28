import { Ellipsis, X } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import type { Seccion } from '../../rutas/secciones';
import { TAMANO_ICONO } from '../iconos';
import { ListaSecciones } from './ListaSecciones';

const ID_PANEL_MAS = 'panel-mas';

const CLASES_ITEM =
  'relative flex min-h-control min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-etiqueta transition-colors';
const CLASES_ACTIVO = `${CLASES_ITEM} font-semibold text-texto-primario`;
const CLASES_INACTIVO = `${CLASES_ITEM} text-texto-suave`;
const CLASES_ICONO = 'flex h-7 w-14 items-center justify-center rounded-full';
const CLASES_ICONO_ACTIVO = `${CLASES_ICONO} bg-primario-suave`;

interface PropiedadesBarraNavegacion {
  enBarra: Seccion[];
  enMas: Seccion[];
}

export function BarraNavegacion({ enBarra, enMas }: PropiedadesBarraNavegacion) {
  const { pathname } = useLocation();
  const [masAbierto, asignarMasAbierto] = useState(false);
  const masActivo = enMas.some(function (seccion) {
    return pathname.startsWith(seccion.ruta);
  });
  const contadoresEnMas = enMas.filter(function (seccion) {
    return seccion.Contador;
  });

  function cerrarMas() {
    asignarMasAbierto(false);
  }

  if (enBarra.length === 0 && enMas.length === 0) {
    return null;
  }

  return (
    <>
      {masAbierto && (
        <div id={ID_PANEL_MAS} className="fixed inset-0 z-40 lg:hidden print:hidden!">
          <button
            type="button"
            aria-label="Cerrar más secciones"
            onClick={cerrarMas}
            className="absolute inset-0 bg-velo"
          />
          <nav
            aria-label="Más secciones"
            className="absolute inset-x-0 bottom-16 max-h-[70dvh] overflow-y-auto rounded-t-lg border-t border-borde bg-superficie-elevada p-2 shadow-dialogo"
          >
            <ListaSecciones secciones={enMas} alElegir={cerrarMas} />
          </nav>
        </div>
      )}
      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 z-50 flex h-16 border-t border-borde bg-superficie shadow-flotante lg:hidden print:hidden!"
      >
        {enBarra.map(function (seccion) {
          const Icono = seccion.icono;
          return (
            <NavLink
              key={seccion.ruta}
              to={seccion.ruta}
              onClick={cerrarMas}
              className={function ({ isActive }) {
                return isActive ? CLASES_ACTIVO : CLASES_INACTIVO;
              }}
            >
              {function ({ isActive }) {
                return (
                  <>
                    <span className={isActive ? CLASES_ICONO_ACTIVO : CLASES_ICONO}>
                      <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
                    </span>
                    {seccion.Contador && (
                      <span className="absolute top-0.5 left-[calc(50%+6px)]">
                        <seccion.Contador />
                      </span>
                    )}
                    <span className="max-w-full truncate px-1">
                      {seccion.etiquetaCorta ?? seccion.etiqueta}
                    </span>
                  </>
                );
              }}
            </NavLink>
          );
        })}
        {enMas.length > 0 && (
          <button
            type="button"
            aria-expanded={masAbierto}
            aria-controls={ID_PANEL_MAS}
            onClick={function () {
              asignarMasAbierto(!masAbierto);
            }}
            className={masActivo || masAbierto ? CLASES_ACTIVO : CLASES_INACTIVO}
          >
            <span className={masActivo || masAbierto ? CLASES_ICONO_ACTIVO : CLASES_ICONO}>
              {masAbierto ? (
                <X size={TAMANO_ICONO.control} aria-hidden="true" />
              ) : (
                <Ellipsis size={TAMANO_ICONO.control} aria-hidden="true" />
              )}
            </span>
            {contadoresEnMas.length > 0 && !masAbierto && (
              <span className="absolute top-0.5 left-[calc(50%+6px)] flex gap-0.5">
                {contadoresEnMas.map(function (seccion) {
                  const Contador = seccion.Contador as NonNullable<Seccion['Contador']>;
                  return <Contador key={seccion.ruta} />;
                })}
              </span>
            )}
            <span>Más</span>
          </button>
        )}
      </nav>
    </>
  );
}
