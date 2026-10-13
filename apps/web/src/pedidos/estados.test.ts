import { ESTADOS_PEDIDO } from '@almacenity/tipos';
import { CircleCheck, CircleX, Clock, FileText, Package, Truck } from 'lucide-react';
import { ESTADOS_PEDIDO_CLIENTE, PASOS_PEDIDO, esEstadoPedido, estadoDelPaso } from './estados';

describe('estados del pedido para el cliente', function () {
  it.each([
    ['pendiente', 'En revisión', 'neutra', Clock],
    ['facturado', 'Confirmado', 'informacion', FileText],
    ['empacado', 'Empacado', 'informacion', Package],
    ['en_reparto', 'En camino', 'informacion', Truck],
    ['entregado', 'Entregado', 'exito', CircleCheck],
    ['cancelado', 'Cancelado', 'peligro', CircleX],
  ] as const)('%s se muestra como "%s"', function (estado, etiqueta, variante, icono) {
    expect(ESTADOS_PEDIDO_CLIENTE[estado]).toEqual({ etiqueta, variante, icono });
  });

  it('cubre todos los estados del pedido', function () {
    expect(Object.keys(ESTADOS_PEDIDO_CLIENTE).sort()).toEqual([...ESTADOS_PEDIDO].sort());
  });

  it('los pasos de la línea de tiempo excluyen cancelado y van en orden', function () {
    expect(PASOS_PEDIDO).toEqual(['pendiente', 'facturado', 'empacado', 'en_reparto', 'entregado']);
  });

  it('marca los pasos completados, el actual y los pendientes', function () {
    expect(
      PASOS_PEDIDO.map(function (paso) {
        return estadoDelPaso(paso, 'empacado');
      }),
    ).toEqual(['completado', 'completado', 'actual', 'pendiente', 'pendiente']);
    expect(estadoDelPaso('entregado', 'entregado')).toBe('actual');
    expect(estadoDelPaso('pendiente', 'pendiente')).toBe('actual');
  });

  it('reconoce solo los estados válidos', function () {
    expect(esEstadoPedido('en_reparto')).toBe(true);
    expect(esEstadoPedido('perdido')).toBe(false);
    expect(esEstadoPedido(null)).toBe(false);
  });
});
