import { Navigate, Outlet, useLocation } from 'react-router';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { RUTA_INICIAR_SESION } from '../sesion/almacenamiento';
import { cumpleRequisito, type RequisitoAcceso } from '../sesion/permisos';
import { useSesion } from '../sesion/useSesion';
import type { EstadoInicioSesion } from './navegacion';

export function RutaProtegida({ permisos, soloClase }: RequisitoAcceso) {
  const { usuario, cargando } = useSesion();
  const ubicacion = useLocation();

  if (cargando) {
    return <IndicadorCarga />;
  }
  if (!usuario) {
    const estado: EstadoInicioSesion = {
      origen: `${ubicacion.pathname}${ubicacion.search}${ubicacion.hash}`,
    };
    return <Navigate to={RUTA_INICIAR_SESION} replace state={estado} />;
  }
  if (!cumpleRequisito(usuario, { permisos, soloClase })) {
    return <Navigate to="/sin-permiso" replace />;
  }
  return <Outlet />;
}
