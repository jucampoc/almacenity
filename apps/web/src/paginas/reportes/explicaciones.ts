export interface Explicacion {
  tema: string;
  texto: string;
}

export const EXPLICACION_FACTURACION: Explicacion = {
  tema: 'facturación',
  texto:
    'Esto suma las facturas hechas en estas fechas, sin contar las anuladas. No significa que ya te hayan pagado todo.',
};

export const EXPLICACION_UTILIDAD_BRUTA: Explicacion = {
  tema: 'utilidad bruta',
  texto:
    'Es lo que queda después de restar lo que costaron los productos y el dinero devuelto por devoluciones aprobadas. Todavía faltan otros gastos, como el arriendo y los sueldos.',
};

export const EXPLICACION_MARGEN: Explicacion = {
  tema: 'margen',
  texto:
    'De cada $100 que quedan después de las devoluciones, aquí ves cuánto queda al restar lo que costaron los productos. Por ejemplo, 25 % quiere decir que te quedan $25. Si no hubo ventas, no se puede calcular.',
};

export const NOTA_FECHAS =
  'La facturación cuenta las facturas por su fecha. La utilidad cuenta los pedidos por el día en que se entregaron. Por eso las dos cifras pueden no coincidir.';
