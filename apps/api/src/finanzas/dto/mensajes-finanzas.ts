export const MENSAJES_PAGO = {
  montoObligatorio: 'El monto es obligatorio',
  montoNumero: 'El monto debe ser un número con máximo 2 decimales',
  montoPositivo: 'El monto debe ser mayor que 0',
  medioObligatorio: 'El medio de pago es obligatorio',
  medioValido: 'El medio de pago debe ser efectivo o transferencia',
  claveObligatoria: 'La clave de idempotencia es obligatoria',
  claveFormato: 'La clave de idempotencia debe ser un UUID v4',
};

export const MENSAJES_CUADRE = {
  repartidorObligatorio: 'El repartidor es obligatorio',
  repartidorValido: 'El repartidor debe ser un número entero positivo',
  montoObligatorio: 'El monto entregado es obligatorio',
  montoNumero: 'El monto entregado debe ser un número con máximo 2 decimales',
  montoNoNegativo: 'El monto entregado no puede ser negativo',
  montoMaximo: 'El monto entregado es demasiado alto',
};
