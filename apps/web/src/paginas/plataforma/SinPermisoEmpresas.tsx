import { EstadoVacio } from '../../componentes/EstadoVacio';

export function SinPermisoEmpresas() {
  return <EstadoVacio mensaje="Tu cuenta de operador no tiene permiso para esta sección." />;
}
