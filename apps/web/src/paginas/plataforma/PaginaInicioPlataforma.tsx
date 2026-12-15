import { Navigate } from 'react-router';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { PERMISO_RECHAZOS, PERMISO_VER, RUTA_RECHAZOS, RUTA_RECLAMOS } from './textos';
import { useOperador } from './useOperador';

export function PaginaInicioPlataforma() {
  useTituloDocumento('Soporte central');
  const { permisos } = useOperador();
  if (permisos.includes(PERMISO_VER)) {
    return <Navigate to={RUTA_RECLAMOS} replace />;
  }
  if (permisos.includes(PERMISO_RECHAZOS)) {
    return <Navigate to={RUTA_RECHAZOS} replace />;
  }
  return <EstadoVacio mensaje="Tu cuenta de operador no tiene funciones de soporte." />;
}
