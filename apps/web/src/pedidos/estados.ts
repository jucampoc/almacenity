import { ESTADOS_PEDIDO, type EstadoPedido } from '@almacenity/tipos';
import {
  CircleCheck,
  CircleX,
  Clock,
  FileText,
  Package,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import type { VarianteEtiqueta } from '../componentes/Etiqueta';

export interface EstadoPedidoCliente {
  etiqueta: string;
  variante: VarianteEtiqueta;
  icono: LucideIcon;
}

export const ESTADOS_PEDIDO_CLIENTE: Record<EstadoPedido, EstadoPedidoCliente> = {
  pendiente: { etiqueta: 'En revisión', variante: 'neutra', icono: Clock },
  facturado: { etiqueta: 'Confirmado', variante: 'informacion', icono: FileText },
  empacado: { etiqueta: 'Empacado', variante: 'informacion', icono: Package },
  en_reparto: { etiqueta: 'En camino', variante: 'informacion', icono: Truck },
  entregado: { etiqueta: 'Entregado', variante: 'exito', icono: CircleCheck },
  cancelado: { etiqueta: 'Cancelado', variante: 'peligro', icono: CircleX },
};

export const PASOS_PEDIDO: EstadoPedido[] = [
  'pendiente',
  'facturado',
  'empacado',
  'en_reparto',
  'entregado',
];

export type EstadoPaso = 'completado' | 'actual' | 'pendiente';

export function esEstadoPedido(valor: string | null): valor is EstadoPedido {
  return valor !== null && (ESTADOS_PEDIDO as readonly string[]).includes(valor);
}

export function estadoDelPaso(paso: EstadoPedido, actual: EstadoPedido): EstadoPaso {
  const indicePaso = PASOS_PEDIDO.indexOf(paso);
  const indiceActual = PASOS_PEDIDO.indexOf(actual);
  if (indicePaso < indiceActual) {
    return 'completado';
  }
  return indicePaso === indiceActual ? 'actual' : 'pendiente';
}
