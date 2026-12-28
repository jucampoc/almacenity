import { SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { matchPath, useLocation } from 'react-router';
import { GRUPOS_SECCIONES, type Seccion } from '../../rutas/secciones';
import { EnlaceRuta } from '../formulario/EnlaceRuta';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesListaSecciones {
  secciones: Seccion[];
  alElegir?: () => void;
}

export function ListaSecciones({ secciones, alElegir }: PropiedadesListaSecciones) {
  const { pathname } = useLocation();
  return (
    <div className="flex flex-col gap-4">
      {GRUPOS_SECCIONES.map(function (grupo) {
        const delGrupo = secciones.filter(function (seccion) {
          return seccion.grupo === grupo.id;
        });
        if (delGrupo.length === 0) {
          return null;
        }
        return (
          <SideNavSection key={grupo.id} title={grupo.titulo}>
            {delGrupo.map(function (seccion) {
              const Icono = seccion.icono;
              return (
                <SideNavItem
                  key={seccion.ruta}
                  as={EnlaceRuta}
                  href={seccion.ruta}
                  label={seccion.etiqueta}
                  icon={<Icono size={TAMANO_ICONO.etiqueta} aria-hidden="true" />}
                  isSelected={matchPath({ path: seccion.ruta, end: false }, pathname) !== null}
                  endContent={seccion.Contador && <seccion.Contador />}
                  onClick={alElegir}
                />
              );
            })}
          </SideNavSection>
        );
      })}
    </div>
  );
}
