import { Navigate } from 'react-router';
import { RUTA_MI_CUENTA } from '../../rutas/navegacion';

export function RedireccionMiCuenta() {
  return <Navigate to={RUTA_MI_CUENTA} replace />;
}
