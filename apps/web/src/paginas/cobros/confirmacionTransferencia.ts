import type { QueryClient } from '@tanstack/react-query';
import { clavesFinanzas } from '../../api/finanzas';

export function invalidarTrasConfirmarTransferencia(clienteConsultas: QueryClient) {
  void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.transferenciasPendientes });
  void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.facturasPorCobrar });
  void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.facturasCompletadas });
  void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.historialCobros });
}
