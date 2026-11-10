import type { EstadoFactura, FormaPago } from '@almacenity/tipos';
import type { VarianteEtiqueta } from '../../componentes/Etiqueta';

export const ESTADOS_FACTURA_ETIQUETA: Record<
  EstadoFactura,
  { etiqueta: string; variante: VarianteEtiqueta }
> = {
  pendiente: { etiqueta: 'Pendiente', variante: 'advertencia' },
  pagada: { etiqueta: 'Pagada', variante: 'exito' },
  anulada: { etiqueta: 'Anulada', variante: 'neutra' },
};

export const FORMAS_PAGO_ETIQUETA: Record<FormaPago, string> = {
  contado: 'Contado',
  financiado: 'Financiado',
};
