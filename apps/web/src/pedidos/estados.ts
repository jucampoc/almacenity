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

const ETIQUETAS_INTERNAS: Record<EstadoPedido, string> = {
  pendiente: 'Pendiente',
  facturado: 'Facturado',
  empacado: 'Empacado',
  en_reparto: 'En reparto',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

export const ESTADOS_PEDIDO_INTERNOS: Record<EstadoPedido, EstadoPedidoCliente> = {
  pendiente: { ...ESTADOS_PEDIDO_CLIENTE.pendiente, etiqueta: ETIQUETAS_INTERNAS.pendiente },
  facturado: { ...ESTADOS_PEDIDO_CLIENTE.facturado, etiqueta: ETIQUETAS_INTERNAS.facturado },
  empacado: { ...ESTADOS_PEDIDO_CLIENTE.empacado, etiqueta: ETIQUETAS_INTERNAS.empacado },
  en_reparto: { ...ESTADOS_PEDIDO_CLIENTE.en_reparto, etiqueta: ETIQUETAS_INTERNAS.en_reparto },
  entregado: { ...ESTADOS_PEDIDO_CLIENTE.entregado, etiqueta: ETIQUETAS_INTERNAS.entregado },
  cancelado: { ...ESTADOS_PEDIDO_CLIENTE.cancelado, etiqueta: ETIQUETAS_INTERNAS.cancelado },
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
