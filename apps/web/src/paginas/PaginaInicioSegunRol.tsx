import { useSesion } from '../sesion/useSesion';
import { PaginaCatalogo } from './catalogo/PaginaCatalogo';
import { PaginaInicio } from './PaginaInicio';

export function PaginaInicioSegunRol() {
  const { usuario } = useSesion();
  return usuario?.clase === 'cliente' ? <PaginaCatalogo /> : <PaginaInicio />;
}
