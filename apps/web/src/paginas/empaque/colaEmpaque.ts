import type {
  LineaPedidoPorEmpacar,
  LineaPendienteEmpaque,
  PaginaPedidosPorEmpacar,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { ErrorApi, lineasDeError } from '../../api/cliente';
import { clavesVentas } from '../../api/ventas';

export const ESTADO_CONFLICTO = 409;

export function clavesMarcado(numero: number) {
  return ['empaque', 'linea', numero] as const;
}

export function esConflicto(error: unknown): boolean {
  return error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO;
}

function esLineaPendiente(valor: unknown): valor is LineaPendienteEmpaque {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    typeof (valor as LineaPendienteEmpaque).varianteId === 'number' &&
    typeof (valor as LineaPendienteEmpaque).nombre === 'string'
  );
}

export function lineasPendientesDeError(error: unknown): LineaPendienteEmpaque[] {
  return lineasDeError(error, ESTADO_CONFLICTO, esLineaPendiente);
}

export function contarEmpacadas(pedido: PedidoPorEmpacar): number {
  return pedido.lineas.filter(function (linea) {
    return linea.empacada;
  }).length;
}

export function contarUnidades(lineas: LineaPedidoPorEmpacar[]): number {
  return lineas.reduce(function (suma, linea) {
    return suma + linea.cantidad;
  }, 0);
}

export function describirLineas(cantidad: number): string {
  return cantidad === 1 ? '1 línea' : `${cantidad} líneas`;
}

export function describirAvance(empacadas: number, total: number): string {
  return `${empacadas} de ${total} ${total === 1 ? 'línea lista' : 'líneas listas'}`;
}

export function describirFaltantes(faltan: number): string {
  if (faltan === 0) {
    return 'No falta ninguna';
  }
  return faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`;
}

export function nombreLinea(linea: LineaPedidoPorEmpacar): string {
  return linea.variante ? `${linea.nombre} (${linea.variante})` : linea.nombre;
}

function transformarCola(
  clienteConsultas: QueryClient,
  transformar: (pagina: PaginaPedidosPorEmpacar) => PaginaPedidosPorEmpacar,
) {
  clienteConsultas.setQueryData<InfiniteData<PaginaPedidosPorEmpacar>>(
    clavesVentas.porEmpacar,
    function (anterior) {
      if (!anterior) {
        return anterior;
      }
      return { ...anterior, pages: anterior.pages.map(transformar) };
    },
  );
}

export function retirarDeLaCola(clienteConsultas: QueryClient, numero: number) {
  transformarCola(clienteConsultas, function (pagina) {
    const pedidos = pagina.pedidos.filter(function (pedido) {
      return pedido.numero !== numero;
    });
    return { ...pagina, total: pagina.total - 1, pedidos };
  });
}

export function actualizarLineaEnCola(
  clienteConsultas: QueryClient,
  numero: number,
  varianteId: number,
  empacada: boolean,
) {
  transformarCola(clienteConsultas, function (pagina) {
    return {
      ...pagina,
      pedidos: pagina.pedidos.map(function (pedido) {
        if (pedido.numero !== numero) {
          return pedido;
        }
        return {
          ...pedido,
          lineas: pedido.lineas.map(function (linea) {
            return linea.varianteId === varianteId ? { ...linea, empacada } : linea;
          }),
        };
      }),
    };
  });
}
