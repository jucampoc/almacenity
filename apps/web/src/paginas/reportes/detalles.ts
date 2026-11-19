import type {
  FiltroReporteVentas,
  ProductoEntregado,
  UtilidadDelDia,
  VentasDelDia,
} from '@almacenity/tipos';
import type { DatoBarra } from '../../componentes/graficas/GraficaBarras';
import type { DatoColumna } from '../../componentes/graficas/GraficaColumnas';
import { formatearPesos } from '../../utilidades/formato';
import {
  describirCantidadFacturas,
  formatearDia,
  formatearUnidades,
  SIN_VARIANTE,
} from './formato';

export function claveDeRango(filtro: FiltroReporteVentas): string {
  return `${filtro.desde}|${filtro.hasta}`;
}

export function columnasFacturacion(dias: VentasDelDia[]): DatoColumna[] {
  return dias.map(function (dia) {
    return {
      clave: dia.fecha,
      etiqueta: formatearDia(dia.fecha),
      valor: dia.total,
      texto: formatearPesos(dia.total),
      detalles: [
        { etiqueta: 'Total facturado', valor: formatearPesos(dia.total) },
        { etiqueta: 'Facturas', valor: describirCantidadFacturas(dia.cantidad) },
      ],
    };
  });
}

export function columnasUtilidad(dias: UtilidadDelDia[]): DatoColumna[] {
  return dias.map(function (dia) {
    return {
      clave: dia.fecha,
      etiqueta: formatearDia(dia.fecha),
      valor: dia.utilidadBruta,
      texto: formatearPesos(dia.utilidadBruta),
      serie: dia.utilidadBruta < 0 ? 'perdida' : 'utilidad',
      detalles: [
        { etiqueta: 'Ventas brutas', valor: formatearPesos(dia.ventasBrutas) },
        { etiqueta: 'Créditos por devoluciones', valor: formatearPesos(dia.creditosAprobados) },
        { etiqueta: 'Ventas netas', valor: formatearPesos(dia.ventasNetas) },
        { etiqueta: 'Costo vendido', valor: formatearPesos(dia.costoVendido) },
        {
          etiqueta: dia.utilidadBruta < 0 ? 'Utilidad bruta (pérdida)' : 'Utilidad bruta',
          valor: formatearPesos(dia.utilidadBruta),
        },
      ],
    };
  });
}

export function barrasProductos(productos: ProductoEntregado[]): DatoBarra[] {
  return productos.map(function (fila) {
    const variante = fila.variante ? fila.variante.nombre : SIN_VARIANTE;
    return {
      clave: String(fila.posicion),
      etiqueta: fila.producto.nombre,
      detalle: variante,
      valor: fila.unidadesEntregadas,
      texto: formatearUnidades(fila.unidadesEntregadas),
      serie: 'unidades',
      detalles: [
        { etiqueta: 'Variante', valor: variante },
        { etiqueta: 'Unidades entregadas', valor: formatearUnidades(fila.unidadesEntregadas) },
        { etiqueta: 'Ventas brutas', valor: formatearPesos(fila.ventasBrutas) },
      ],
    };
  });
}
