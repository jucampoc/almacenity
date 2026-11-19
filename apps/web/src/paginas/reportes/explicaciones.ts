export interface Explicacion {
  tema: string;
  texto: string;
}

export const EXPLICACION_FACTURACION: Explicacion = {
  tema: 'facturación',
  texto:
    'Suma de las facturas no anuladas emitidas en el período elegido. Se cuenta por la fecha de cada factura, así que no significa que todo ese dinero ya se haya cobrado.',
};

export const EXPLICACION_UTILIDAD_BRUTA: Explicacion = {
  tema: 'utilidad bruta',
  texto:
    'Ventas netas menos el costo de los productos vendidos. Las ventas netas ya descuentan los créditos de devoluciones aprobadas. No incluye otros gastos del negocio, así que no es la ganancia final. Se cuenta por la fecha de entrega de los pedidos, y los créditos por la fecha en que se aprobó la devolución; por eso no tiene que coincidir con la facturación del mismo período, que se cuenta por fecha de factura.',
};

export const EXPLICACION_MARGEN: Explicacion = {
  tema: 'margen',
  texto:
    'Qué porcentaje de las ventas netas queda como utilidad bruta. Por ejemplo, un margen de 25 % significa que de cada $ 100 vendidos quedan $ 25 después de pagar el costo de los productos. Si no hay ventas netas positivas, no se puede calcular.',
};
