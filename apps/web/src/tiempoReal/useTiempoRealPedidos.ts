import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { invalidarListasVentas } from '../api/ventas';
import { leerToken } from '../sesion/almacenamiento';
import { useSesion } from '../sesion/useSesion';
import { puedeVerPedidos } from '../pedidos/permisos';
import { abrirCanalEventos } from './canalEventos';

export function useTiempoRealPedidos(): void {
  const { usuario } = useSesion();
  const clienteConsultas = useQueryClient();
  const habilitado = usuario !== null && puedeVerPedidos(usuario);
  const idUsuario = usuario?.id ?? null;

  useEffect(
    function () {
      const token = leerToken();
      if (!habilitado || idUsuario === null || !token) {
        return;
      }
      let conectadoAntes = false;
      return abrirCanalEventos({
        token,
        alEvento: function (tipo) {
          if (tipo === 'conectado' && !conectadoAntes) {
            conectadoAntes = true;
            return;
          }
          if (tipo === 'conectado' || tipo === 'pedidos') {
            void invalidarListasVentas(clienteConsultas);
          }
        },
      });
    },
    [habilitado, idUsuario, clienteConsultas],
  );
}
