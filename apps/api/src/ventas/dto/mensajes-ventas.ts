export const MENSAJES_PEDIDO = {
  varianteObligatoria: 'La variante es obligatoria',
  varianteEntero: 'La variante debe ser un número entero positivo',
  cantidadObligatoria: 'La cantidad es obligatoria',
  cantidadEntero: 'La cantidad debe ser un número entero',
  cantidadMinima: 'La cantidad debe ser al menos 1',
  cantidadMaxima: 'La cantidad no puede ser mayor a 10000',
  precioObligatorio: 'El precio esperado es obligatorio',
  precioNumero: 'El precio esperado debe ser un número con máximo 2 decimales',
  precioMinimo: 'El precio esperado no puede ser negativo',
  lineasObligatorias: 'Las líneas son obligatorias',
  lineasArreglo: 'Las líneas deben ser una lista',
  lineasMinimo: 'El pedido debe tener al menos una línea',
  lineasMaximo: 'El pedido puede tener como máximo 50 líneas',
  notaTexto: 'La nota debe ser un texto',
  notaLongitud: 'La nota no puede tener más de 500 caracteres',
  claveObligatoria: 'La clave de idempotencia es obligatoria',
  claveFormato: 'La clave de idempotencia debe ser un UUID v4',
  codigoMayorista: 'El enlace mayorista no es válido',
};

export const MENSAJES_PAGINACION = {
  paginaMinima: 'La página debe ser un número entero mayor o igual a 1',
  porPaginaRango: 'El tamaño de página debe ser un número entero entre 1 y 50',
};

export const MENSAJES_LISTAR_DEVOLUCIONES = {
  ...MENSAJES_PAGINACION,
  estadoInvalido: 'El estado debe ser pendiente, aprobada o rechazada',
};

export const MENSAJES_REGISTRAR_DEVOLUCION = {
  lineaObligatoria: 'La línea del pedido es obligatoria',
  lineaEntero: 'La línea del pedido debe ser un número entero positivo',
  cantidadObligatoria: 'La cantidad es obligatoria',
  cantidadEntero: 'La cantidad debe ser un número entero',
  cantidadMinima: 'La cantidad debe ser al menos 1',
  cantidadMaxima: 'La cantidad no puede ser mayor a 10000',
  motivoObligatorio: 'El motivo de la devolución es obligatorio',
  motivoTexto: 'El motivo debe ser un texto',
  motivoLongitud: 'El motivo debe tener entre 3 y 500 caracteres',
};

export const MENSAJES_RESOLVER_DEVOLUCION = {
  estadoObligatorio: 'El estado es obligatorio',
  estadoInvalido: 'El estado debe ser aprobada o rechazada',
};

export const MENSAJES_MIS_PEDIDOS = {
  ...MENSAJES_PAGINACION,
  estadoInvalido:
    'El estado debe ser pendiente, facturado, empacado, en_reparto, entregado o cancelado',
  numeroEntero: 'El número de pedido debe ser un número entero',
};

export const MENSAJES_LISTAR_PEDIDOS = {
  ...MENSAJES_MIS_PEDIDOS,
  clienteEntero: 'El cliente debe ser un número entero positivo',
  desdeFormato: 'La fecha desde debe tener el formato AAAA-MM-DD',
  desdeInvalida: 'La fecha desde no es una fecha válida',
  hastaFormato: 'La fecha hasta debe tener el formato AAAA-MM-DD',
  hastaInvalida: 'La fecha hasta no es una fecha válida',
};

export const MENSAJES_PEDIDO_POR_CLIENTE = {
  clienteObligatorio: 'El cliente es obligatorio',
  clienteEntero: 'El cliente debe ser un número entero positivo',
};

export const MENSAJES_ASIGNACION = {
  repartidorValido:
    'El repartidor debe ser un número entero positivo, o null para dejar el pedido sin asignar',
};

export const MENSAJES_EDICION = {
  versionObligatoria: 'La versión esperada del pedido es obligatoria',
  versionFormato: 'La versión esperada debe ser una fecha ISO 8601',
  motivoTexto: 'El motivo debe ser un texto',
  motivoObligatorio: 'El motivo de la cancelación es obligatorio',
  motivoLongitud: 'El motivo debe tener entre 3 y 300 caracteres',
  motivoMaximo: 'El motivo no puede tener más de 300 caracteres',
};

export const MENSAJES_LISTAR_FACTURAS = {
  ...MENSAJES_PAGINACION,
  estadoInvalido: 'El estado debe ser pendiente, pagada o anulada',
  clienteEntero: 'El cliente debe ser un número entero positivo',
  desdeFormato: 'La fecha desde debe tener el formato AAAA-MM-DD',
  desdeInvalida: 'La fecha desde no es una fecha válida',
  hastaFormato: 'La fecha hasta debe tener el formato AAAA-MM-DD',
  hastaInvalida: 'La fecha hasta no es una fecha válida',
};

export const MENSAJE_NUMERO_FACTURA = 'El número de factura debe ser un número entero';

export const MENSAJES_ANULACION = {
  motivoObligatorio: 'El motivo de la anulación es obligatorio',
  motivoTexto: 'El motivo debe ser un texto',
  motivoLongitud: 'El motivo debe tener entre 3 y 300 caracteres',
};
