import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useState } from 'react';
import { invalidarListasVentas } from '../api/ventas';
import { clasificarErrorEdicion, MENSAJE_PEDIDO_CAMBIO } from './conflictos';

export interface AvisoGestion {
  tipo: 'exito' | 'advertencia';
  texto: string;
}

export function useGestionPedido<P extends { version: string }>(clave: QueryKey) {
  const clienteConsultas = useQueryClient();
  const [editando, asignarEditando] = useState(false);
  const [aviso, asignarAviso] = useState<AvisoGestion | null>(null);
  const [error, asignarError] = useState<unknown>(null);

  function reemplazar(pedido: P, nuevoAviso: AvisoGestion) {
    clienteConsultas.setQueryData(clave, pedido);
    asignarEditando(false);
    asignarError(null);
    asignarAviso(nuevoAviso);
  }

  function alGuardar(pedido: P) {
    reemplazar(pedido, { tipo: 'exito', texto: 'Cambios guardados' });
    void invalidarListasVentas(clienteConsultas);
  }

  function alConflictoVersion(pedido: P) {
    reemplazar(pedido, { tipo: 'advertencia', texto: MENSAJE_PEDIDO_CAMBIO });
  }

  function alConflictoEstado(mensaje: string) {
    asignarEditando(false);
    asignarError(null);
    asignarAviso({ tipo: 'advertencia', texto: mensaje });
    void clienteConsultas.invalidateQueries({ queryKey: clave });
    void invalidarListasVentas(clienteConsultas);
  }

  function editar() {
    asignarAviso(null);
    asignarError(null);
    asignarEditando(true);
  }

  async function cancelar(operacion: () => Promise<P>): Promise<boolean> {
    asignarAviso(null);
    asignarError(null);
    try {
      const pedido = await operacion();
      reemplazar(pedido, { tipo: 'exito', texto: 'Pedido cancelado' });
      void invalidarListasVentas(clienteConsultas);
      return true;
    } catch (motivo) {
      const clasificado = clasificarErrorEdicion<P>(motivo);
      if (clasificado.tipo === 'version') {
        alConflictoVersion(clasificado.pedido);
        return true;
      }
      if (clasificado.tipo === 'estado') {
        alConflictoEstado(clasificado.mensaje);
        return true;
      }
      asignarError(motivo);
      return false;
    }
  }

  return {
    editando,
    aviso,
    error,
    editar,
    cerrarEdicion: function () {
      asignarEditando(false);
    },
    alGuardar,
    alConflictoVersion,
    alConflictoEstado,
    cancelar,
  };
}
