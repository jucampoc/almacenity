import type {
  LineaPedidoPorEmpacar,
  LineaPendienteEmpaque,
  PaginaPedidosPorEmpacar,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import type { QueryClient } from '@tanstack/react-query';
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

export const POR_PAGINA_EMPAQUE = 20;

function cambiarLinea(
  pedido: PedidoPorEmpacar,
  varianteId: number,
  empacada: boolean,
): PedidoPorEmpacar {
  return {
    ...pedido,
    lineas: pedido.lineas.map(function (linea) {
      return linea.varianteId === varianteId ? { ...linea, empacada } : linea;
    }),
  };
}

export function retirarDeLaCola(clienteConsultas: QueryClient, numero: number) {
  clienteConsultas.setQueriesData<PaginaPedidosPorEmpacar>(
    { queryKey: clavesVentas.colasEmpaque },
    function (pagina) {
      if (!pagina) {
        return pagina;
      }
      const pedidos = pagina.pedidos.filter(function (pedido) {
        return pedido.numero !== numero;
      });
      if (pedidos.length === pagina.pedidos.length) {
        return pagina;
      }
      const total = pagina.total - 1;
      return {
        ...pagina,
        pedidos,
        total,
        totalPaginas: Math.ceil(total / pagina.porPagina),
      };
    },
  );
  clienteConsultas.removeQueries({ queryKey: clavesVentas.pedidoPorEmpacar(numero) });
}

export function actualizarLineaEnCola(
  clienteConsultas: QueryClient,
  numero: number,
  varianteId: number,
  empacada: boolean,
) {
  clienteConsultas.setQueriesData<PaginaPedidosPorEmpacar>(
    { queryKey: clavesVentas.colasEmpaque },
    function (pagina) {
      if (!pagina) {
        return pagina;
      }
      return {
        ...pagina,
        pedidos: pagina.pedidos.map(function (pedido) {
          return pedido.numero === numero ? cambiarLinea(pedido, varianteId, empacada) : pedido;
        }),
      };
    },
  );
  clienteConsultas.setQueryData<PedidoPorEmpacar>(
    clavesVentas.pedidoPorEmpacar(numero),
    function (pedido) {
      return pedido ? cambiarLinea(pedido, varianteId, empacada) : pedido;
    },
  );
}
