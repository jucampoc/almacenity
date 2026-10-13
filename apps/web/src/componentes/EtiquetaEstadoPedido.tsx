import type { EstadoPedido } from '@almacenity/tipos';
import { ESTADOS_PEDIDO_CLIENTE } from '../pedidos/estados';
import { Etiqueta } from './Etiqueta';

interface PropiedadesEtiquetaEstadoPedido {
  estado: EstadoPedido;
}

export function EtiquetaEstadoPedido({ estado }: PropiedadesEtiquetaEstadoPedido) {
  const datos = ESTADOS_PEDIDO_CLIENTE[estado];
  return (
    <Etiqueta variante={datos.variante} icono={datos.icono}>
      {datos.etiqueta}
    </Etiqueta>
  );
}
