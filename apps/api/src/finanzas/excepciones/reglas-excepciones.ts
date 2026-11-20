import {
  ACCIONES_EXCEPCION_PAGO,
  type AccionExcepcionPago,
  type CustodiaExcepcionPago,
  type EstadoExcepcionPago,
  type EstadoPagoRegistrado,
  type MedioPago,
} from '@almacenity/tipos';

export const NOTA_APERTURA_INCOHERENTE =
  'Custodia no determinable al anular: los datos del pago son incoherentes';

export interface DatosPagoParaCustodia {
  medio: MedioPago;
  confirmado: boolean;
  cuadreId: number | null;
  recibidoPorId: number;
  cuadreRecibidoPorId: number | null;
}

export interface CustodiaInicial {
  custodia: CustodiaExcepcionPago;
  custodioId: number | null;
  incoherente: boolean;
}

export function custodiaInicial(pago: DatosPagoParaCustodia): CustodiaInicial {
  if (pago.medio === 'transferencia' && pago.cuadreId === null) {
    return pago.confirmado
      ? { custodia: 'banco', custodioId: null, incoherente: false }
      : { custodia: 'sin_verificar', custodioId: null, incoherente: false };
  }
  if (pago.medio === 'efectivo' && pago.cuadreId === null && !pago.confirmado) {
    return { custodia: 'persona', custodioId: pago.recibidoPorId, incoherente: false };
  }
  if (
    pago.medio === 'efectivo' &&
    pago.cuadreId !== null &&
    pago.confirmado &&
    pago.cuadreRecibidoPorId !== null
  ) {
    return { custodia: 'persona', custodioId: pago.cuadreRecibidoPorId, incoherente: false };
  }
  return { custodia: 'sin_verificar', custodioId: null, incoherente: true };
}

export function estadoDelPago(pago: {
  confirmado: boolean;
  cuadreId: number | null;
}): EstadoPagoRegistrado {
  if (pago.cuadreId !== null) {
    return 'cuadrado';
  }
  return pago.confirmado ? 'confirmado' : 'pendiente';
}

export interface DatosParaAcciones {
  estado: EstadoExcepcionPago;
  custodia: CustodiaExcepcionPago;
  custodioId: number | null;
  cantidadEventos: number;
  pago: {
    medio: MedioPago;
    confirmado: boolean;
    cuadreId: number | null;
    recibidoPorId: number;
  };
}

function admiteRegistroPorError(datos: DatosParaAcciones): boolean {
  return (
    datos.pago.medio === 'efectivo' &&
    !datos.pago.confirmado &&
    datos.pago.cuadreId === null &&
    datos.custodioId === datos.pago.recibidoPorId &&
    datos.cantidadEventos === 1
  );
}

export function accionesDisponibles(datos: DatosParaAcciones): AccionExcepcionPago[] {
  if (datos.estado === 'cerrada') {
    return [];
  }
  const permitidas = new Set<AccionExcepcionPago>();
  if (datos.custodia === 'sin_verificar') {
    permitidas.add('verificar_recepcion');
    if (datos.pago.medio === 'transferencia' && !datos.pago.confirmado) {
      permitidas.add('marcar_no_recibida');
    }
    if (datos.pago.medio === 'efectivo') {
      permitidas.add('registrado_por_error');
    }
  } else if (datos.custodia === 'banco') {
    permitidas.add('devolver_al_cliente');
  } else {
    permitidas.add('entregar_a_bodega');
    permitidas.add('devolver_al_cliente');
    if (admiteRegistroPorError(datos)) {
      permitidas.add('registrado_por_error');
    }
  }
  return ACCIONES_EXCEPCION_PAGO.filter(function (accion) {
    return permitidas.has(accion);
  });
}
