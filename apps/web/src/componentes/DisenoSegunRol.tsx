import { useSesion } from '../sesion/useSesion';
import { DisenoCatalogo } from './catalogo/DisenoCatalogo';
import { DisenoAplicacion } from './DisenoAplicacion';

export function DisenoSegunRol() {
  const { usuario } = useSesion();
  return usuario?.clase === 'cliente' ? <DisenoCatalogo /> : <DisenoAplicacion />;
}
