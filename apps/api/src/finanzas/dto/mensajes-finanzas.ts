export const MENSAJES_PAGO = {
  montoObligatorio: 'El monto es obligatorio',
  montoNumero: 'El monto debe ser un número con máximo 2 decimales',
  montoPositivo: 'El monto debe ser mayor que 0',
  medioObligatorio: 'El medio de pago es obligatorio',
  medioValido: 'El medio de pago debe ser efectivo o transferencia',
  claveObligatoria: 'La clave de idempotencia es obligatoria',
  claveFormato: 'La clave de idempotencia debe ser un UUID v4',
  notaTexto: 'La nota debe ser un texto',
  notaLongitud: 'La nota no puede tener más de 500 caracteres',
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

export const MENSAJES_EXCEPCION = {
  estadoValido: 'El estado debe ser abierta o cerrada',
  medioValido: 'El medio de pago debe ser efectivo o transferencia',
  custodiaValida: 'La custodia debe ser sin_verificar, banco o persona',
  accionObligatoria: 'La acción es obligatoria',
  accionValida: 'La acción no es válida',
  notaObligatoria: 'La nota es obligatoria',
  notaTexto: 'La nota debe ser un texto de máximo 500 caracteres',
  fechaObligatoria: 'La fecha del hecho es obligatoria',
  fechaFormato: 'La fecha del hecho debe ser una fecha y hora válida en formato ISO 8601',
  referenciaTexto: 'La referencia debe ser un texto de máximo 100 caracteres',
  custodiaDestino: 'La custodia debe ser banco o persona',
  personaValida: 'La persona debe ser un número entero positivo',
  medioSalidaValido: 'El medio de la devolución debe ser efectivo o transferencia',
  versionObligatoria: 'La versión esperada es obligatoria',
  versionValida: 'La versión esperada debe ser un número entero positivo',
  claveObligatoria: 'La clave de idempotencia es obligatoria',
  claveFormato: 'La clave de idempotencia debe ser un UUID v4',
};

export const MENSAJES_HISTORIAL_COBROS = {
  medioValido: 'El medio de pago debe ser efectivo o transferencia',
  estadoValido: 'El estado del pago debe ser pendiente, confirmado o cuadrado',
};
