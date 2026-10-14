import { useState } from 'react';
import { cambiarCantidadLinea, quitarLinea, type DatosLineaCarrito } from '../carrito/lineas';
import {
  agregarSinRepetir,
  enfocarLinea,
  type LineaEditable,
  type ResultadoAgregarLinea,
} from './lineasPedido';

export function useLineasPedido(iniciales: LineaEditable[]) {
  const [lineas, asignarLineas] = useState<LineaEditable[]>(iniciales);

  function agregar(datos: DatosLineaCarrito): ResultadoAgregarLinea {
    const { lineas: siguientes, resultado } = agregarSinRepetir(lineas, datos);
    if (resultado === 'repetida') {
      enfocarLinea(datos.varianteId);
    } else if (resultado === 'agregada') {
      asignarLineas(siguientes);
    }
    return resultado;
  }

  function cambiarCantidad(varianteId: number, cantidad: number) {
    asignarLineas(cambiarCantidadLinea(lineas, varianteId, cantidad));
  }

  function quitar(varianteId: number) {
    asignarLineas(quitarLinea(lineas, varianteId));
  }

  return { lineas, asignarLineas, agregar, cambiarCantidad, quitar };
}
