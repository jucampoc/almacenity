import { Navigate, useLocation } from 'react-router';
import { RUTA_INICIAR_SESION } from '../sesion/almacenamiento';

export function RedireccionInicioSesion() {
  const ubicacion = useLocation();
  return (
    <Navigate
      to={{ pathname: RUTA_INICIAR_SESION, search: ubicacion.search, hash: ubicacion.hash }}
      replace
      state={ubicacion.state}
    />
  );
}
