import { Navigate, Outlet, useLocation } from 'react-router';
import type { Rol } from '@almacenity/tipos';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { useSesion } from '../sesion/useSesion';
import { veTodasLasSecciones } from './secciones';
import type { EstadoInicioSesion } from './navegacion';

interface PropiedadesRutaProtegida {
  roles?: Rol[];
}

export function RutaProtegida({ roles }: PropiedadesRutaProtegida) {
  const { usuario, cargando } = useSesion();
  const ubicacion = useLocation();

  if (cargando) {
    return <IndicadorCarga />;
  }
  if (!usuario) {
    const estado: EstadoInicioSesion = {
      origen: `${ubicacion.pathname}${ubicacion.search}${ubicacion.hash}`,
    };
    return <Navigate to="/iniciar-sesion" replace state={estado} />;
  }
  if (roles && !veTodasLasSecciones(usuario.rol) && !roles.includes(usuario.rol)) {
    return <Navigate to="/sin-permiso" replace />;
  }
  return <Outlet />;
}
