import type {
  FiltroEmpleados,
  SolicitudActualizarEmpleado,
  UsuarioResumen,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_EMPLEADOS = '/seguridad/empleados';

export const clavesEmpleados = {
  todas: ['empleados'] as const,
  lista: function (filtro: FiltroEmpleados) {
    return ['empleados', 'lista', filtro] as const;
  },
  detalle: function (id: number) {
    return ['empleados', 'detalle', id] as const;
  },
};

export function listarEmpleados(filtro: FiltroEmpleados): Promise<UsuarioResumen[]> {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  const texto = parametros.toString();
  return solicitar<UsuarioResumen[]>(`${RUTA_EMPLEADOS}${texto ? `?${texto}` : ''}`);
}

export function obtenerEmpleado(id: number): Promise<UsuarioResumen> {
  return solicitar<UsuarioResumen>(`${RUTA_EMPLEADOS}/${id}`);
}

export function actualizarEmpleado(
  id: number,
  solicitud: SolicitudActualizarEmpleado,
): Promise<UsuarioResumen> {
  return solicitar<UsuarioResumen>(`${RUTA_EMPLEADOS}/${id}`, {
    metodo: 'PATCH',
    cuerpo: solicitud,
  });
}
