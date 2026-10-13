import { createContext } from 'react';
import type { CambioCarrito, DatosLineaCarrito, LineaCarrito, ResultadoAgregar } from './lineas';

export type ResultadoAgregarCarrito = Omit<ResultadoAgregar, 'lineas'>;

export interface ValorCarrito {
  lineas: LineaCarrito[];
  unidades: number;
  total: number;
  agregar: (datos: DatosLineaCarrito, cantidad: number) => ResultadoAgregarCarrito;
  cambiarCantidad: (varianteId: number, cantidad: number) => void;
  quitar: (varianteId: number) => void;
  vaciar: () => void;
  revalidar: () => Promise<CambioCarrito[]>;
}

export const ContextoCarrito = createContext<ValorCarrito | null>(null);
