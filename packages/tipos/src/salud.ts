export interface RespuestaVida {
  estado: 'vivo';
}

export type EstadoDependencia = 'disponible' | 'no_disponible';

export interface RespuestaDisponibilidad {
  estado: EstadoDependencia;
  dependencias: { baseDatos: EstadoDependencia; limites: EstadoDependencia };
}
