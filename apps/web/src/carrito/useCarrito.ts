import { useContext } from 'react';
import { ContextoCarrito, type ValorCarrito } from './contexto';

export function useCarrito(): ValorCarrito {
  const valor = useContext(ContextoCarrito);
  if (!valor) {
    throw new Error('useCarrito debe usarse dentro de ProveedorCarrito');
  }
  return valor;
}
