import { aCentavos, type LineaCarrito } from '../carrito/lineas';

export const CLAVE_IDEMPOTENCIA = 'almacenity.pedido.clave';
export const CLAVE_IDEMPOTENCIA_EMPLEADO = 'almacenity.pedido-empleado.clave';

interface ClaveGuardada {
  clave: string;
  firma: string;
}

export function generarUuid(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, function (byte) {
    return byte.toString(16).padStart(2, '0');
  }).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface LineaFirmada {
  varianteId: number;
  cantidad: number;
  precio: number;
}

function firmaLineas(lineas: LineaFirmada[]): number[][] {
  return lineas
    .map(function (linea) {
      return [linea.varianteId, linea.cantidad, aCentavos(linea.precio)];
    })
    .sort(function (a, b) {
      return a[0] - b[0];
    });
}

export function firmaCarrito(lineas: LineaCarrito[]): string {
  return JSON.stringify(
    firmaLineas(
      lineas.filter(function (linea) {
        return !linea.noDisponible;
      }),
    ),
  );
}

export function firmaPedidoPorCliente(clienteId: number, lineas: LineaFirmada[]): string {
  return JSON.stringify({ clienteId, lineas: firmaLineas(lineas) });
}

export function claveIdempotenciaEmpleado(usuarioId: number): string {
  return `${CLAVE_IDEMPOTENCIA_EMPLEADO}.${usuarioId}`;
}

function leerGuardada(almacen: string): ClaveGuardada | null {
  try {
    const texto = sessionStorage.getItem(almacen);
    if (!texto) {
      return null;
    }
    const guardada = JSON.parse(texto) as Partial<ClaveGuardada>;
    if (typeof guardada.clave !== 'string' || typeof guardada.firma !== 'string') {
      return null;
    }
    return { clave: guardada.clave, firma: guardada.firma };
  } catch {
    return null;
  }
}

export function obtenerClaveIdempotencia(firma: string, almacen = CLAVE_IDEMPOTENCIA): string {
  const guardada = leerGuardada(almacen);
  if (guardada && guardada.firma === firma) {
    return guardada.clave;
  }
  const nueva: ClaveGuardada = { clave: generarUuid(), firma };
  try {
    sessionStorage.setItem(almacen, JSON.stringify(nueva));
  } catch {
    return nueva.clave;
  }
  return nueva.clave;
}

export function descartarClaveIdempotencia(almacen = CLAVE_IDEMPOTENCIA): void {
  try {
    sessionStorage.removeItem(almacen);
  } catch {
    return;
  }
}
