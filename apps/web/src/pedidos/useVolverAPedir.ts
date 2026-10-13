import type { DetallePedidoCliente } from '@almacenity/tipos';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { CambioCarrito } from '../carrito/lineas';
import { useCarrito } from '../carrito/useCarrito';
import { datosDesdeLineaPedido, type EstadoVolverAPedir } from './volverAPedir';

export const RUTA_CARRITO = '/catalogo/carrito';

export function useVolverAPedir() {
  const { lineas, agregar, revalidar } = useCarrito();
  const navegar = useNavigate();
  const [agregando, asignarAgregando] = useState(false);

  async function volverAPedir(pedido: DetallePedidoCliente) {
    asignarAgregando(true);
    let agregados = 0;
    let sinEspacio = 0;
    for (const linea of pedido.lineas) {
      const existente = lineas.find(function (enCarrito) {
        return enCarrito.varianteId === linea.varianteId && !enCarrito.noDisponible;
      });
      const enCarrito = existente ? existente.cantidad : 0;
      const resultado = agregar(
        datosDesdeLineaPedido(linea, enCarrito + linea.cantidad),
        linea.cantidad,
      );
      if (resultado.agregado) {
        agregados += 1;
      } else if (resultado.maximoLineas) {
        sinEspacio += 1;
      }
    }
    const cambios = await revalidar().catch(function (): CambioCarrito[] {
      return [];
    });
    const estado: EstadoVolverAPedir = {
      volverAPedir: { numero: pedido.numero, agregados, sinEspacio, cambios },
    };
    navegar(RUTA_CARRITO, { state: estado });
  }

  return { volverAPedir, agregando };
}
