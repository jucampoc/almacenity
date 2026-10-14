import type { EstadoPedido } from '@almacenity/tipos';
import { ESTADOS_PEDIDO_CLIENTE, ESTADOS_PEDIDO_INTERNOS } from '../pedidos/estados';
import { Etiqueta } from './Etiqueta';

interface PropiedadesEtiquetaEstadoPedido {
  estado: EstadoPedido;
  interna?: boolean;
}

export function EtiquetaEstadoPedido({ estado, interna = false }: PropiedadesEtiquetaEstadoPedido) {
  const datos = (interna ? ESTADOS_PEDIDO_INTERNOS : ESTADOS_PEDIDO_CLIENTE)[estado];
  return (
    <Etiqueta variante={datos.variante} icono={datos.icono}>
      {datos.etiqueta}
    </Etiqueta>
  );
}
