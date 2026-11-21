import type { EstadoCuotaFactura, EstadoFactura, FormaPago } from '@almacenity/tipos';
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

export const ESTADOS_CUOTA_ETIQUETA: Record<
  EstadoCuotaFactura,
  { etiqueta: string; variante: VarianteEtiqueta }
> = {
  pagada: { etiqueta: 'Pagada', variante: 'exito' },
  cubierta: { etiqueta: 'Cubierta con crédito', variante: 'exito' },
  en_verificacion: { etiqueta: 'En verificación', variante: 'informacion' },
  vencida: { etiqueta: 'Vencida', variante: 'peligro' },
  parcial: { etiqueta: 'Abono parcial', variante: 'advertencia' },
  pendiente: { etiqueta: 'Pendiente', variante: 'neutra' },
};
