import { Navigate } from 'react-router';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import {
  PERMISO_DOMINIOS,
  PERMISO_EMPRESAS_VER,
  PERMISO_RECHAZOS,
  PERMISO_RECUPERACIONES_VER,
  PERMISO_VER,
  RUTA_DOMINIOS,
  RUTA_EMPRESAS,
  RUTA_RECHAZOS,
  RUTA_RECLAMOS,
  RUTA_RECUPERACIONES,
  TITULO_PLATAFORMA,
} from './textos';
import { useOperador } from './useOperador';

export function PaginaInicioPlataforma() {
  useTituloDocumento(TITULO_PLATAFORMA);
  const { permisos } = useOperador();
  if (permisos.includes(PERMISO_EMPRESAS_VER)) {
    return <Navigate to={RUTA_EMPRESAS} replace />;
  }
  if (permisos.includes(PERMISO_VER)) {
    return <Navigate to={RUTA_RECLAMOS} replace />;
  }
  if (permisos.includes(PERMISO_RECUPERACIONES_VER)) {
    return <Navigate to={RUTA_RECUPERACIONES} replace />;
  }
  if (permisos.includes(PERMISO_RECHAZOS)) {
    return <Navigate to={RUTA_RECHAZOS} replace />;
  }
  if (permisos.includes(PERMISO_DOMINIOS)) {
    return <Navigate to={RUTA_DOMINIOS} replace />;
  }
  return <EstadoVacio mensaje="Tu cuenta de operador no tiene funciones asignadas." />;
}
