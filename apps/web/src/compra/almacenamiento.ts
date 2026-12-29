import type { LineaTraspasoCompra } from '@almacenity/tipos';

const CLAVE_COMPRA = 'almacenity.compra';
export const CLAVE_IDEMPOTENCIA_COMPRA = 'almacenity.compra.clave';

export interface CompraEnCurso {
  codigoEmpresa: string;
  lineas: LineaTraspasoCompra[];
  codigoMayorista?: string;
}

function esLinea(valor: unknown): valor is LineaTraspasoCompra {
  if (valor === null || typeof valor !== 'object') {
    return false;
  }
  const linea = valor as Record<string, unknown>;
  return (
    Number.isInteger(linea.varianteId) &&
    Number.isInteger(linea.cantidad) &&
    (linea.cantidad as number) > 0
  );
}

export function leerCompraEnCurso(codigoEmpresa: string): CompraEnCurso | null {
  try {
    const texto = sessionStorage.getItem(CLAVE_COMPRA);
    if (!texto) {
      return null;
    }
    const guardada = JSON.parse(texto) as Partial<CompraEnCurso>;
    if (
      guardada.codigoEmpresa !== codigoEmpresa ||
      !Array.isArray(guardada.lineas) ||
      guardada.lineas.length === 0 ||
      !guardada.lineas.every(esLinea)
    ) {
      return null;
    }
    return {
      codigoEmpresa,
      lineas: guardada.lineas,
      ...(typeof guardada.codigoMayorista === 'string'
        ? { codigoMayorista: guardada.codigoMayorista }
        : {}),
    };
  } catch {
    return null;
  }
}

export function guardarCompraEnCurso(compra: CompraEnCurso): void {
  try {
    sessionStorage.setItem(CLAVE_COMPRA, JSON.stringify(compra));
  } catch {
    return;
  }
}

export function descartarCompraEnCurso(): void {
  try {
    sessionStorage.removeItem(CLAVE_COMPRA);
    sessionStorage.removeItem(CLAVE_IDEMPOTENCIA_COMPRA);
  } catch {
    return;
  }
}

export function leerFragmento(): string {
  return window.location.hash.replace(/^#/, '');
}

export function borrarFragmento(): void {
  if (window.location.hash) {
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  }
}
