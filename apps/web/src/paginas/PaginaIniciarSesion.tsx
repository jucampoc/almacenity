import { AccesoCuentaEmpresa } from './acceso/AccesoCuentaEmpresa';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

export function PaginaIniciarSesion() {
  useTituloDocumento('Iniciar sesión');
  return <AccesoCuentaEmpresa />;
}
