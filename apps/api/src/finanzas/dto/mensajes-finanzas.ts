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
  repartidorObligatorio: 'La persona responsable es obligatoria',
  repartidorValido: 'La persona responsable debe ser un número entero positivo',
  montoObligatorio: 'El monto entregado es obligatorio',
  montoNumero: 'El monto entregado debe ser un número con máximo 2 decimales',
  montoNoNegativo: 'El monto entregado no puede ser negativo',
  montoMaximo: 'El monto entregado es demasiado alto',
};

export const MENSAJES_LISTAR_CUADRES = {
  repartidorEntero: 'La persona responsable debe ser un número entero positivo',
  desdeFormato: 'La fecha desde debe tener el formato AAAA-MM-DD',
  desdeInvalida: 'La fecha desde no es una fecha válida',
  hastaFormato: 'La fecha hasta debe tener el formato AAAA-MM-DD',
  hastaInvalida: 'La fecha hasta no es una fecha válida',
};

export const MENSAJES_REPORTE_VENTAS = {
  desdeObligatoria: 'La fecha desde es obligatoria',
  desdeFormato: 'La fecha desde debe tener el formato AAAA-MM-DD',
  desdeInvalida: 'La fecha desde no es una fecha válida',
  hastaObligatoria: 'La fecha hasta es obligatoria',
  hastaFormato: 'La fecha hasta debe tener el formato AAAA-MM-DD',
  hastaInvalida: 'La fecha hasta no es una fecha válida',
};
