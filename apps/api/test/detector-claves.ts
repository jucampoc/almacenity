export const PATRON_COSTO = /costo|valorReposicion/i;

export function buscarClaves(valor: unknown, patron: RegExp, ruta = ''): string[] {
  if (Array.isArray(valor)) {
    return valor.flatMap(function (elemento, indice) {
      return buscarClaves(elemento, patron, `${ruta}[${indice}]`);
    });
  }
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor).flatMap(function ([clave, interno]) {
      const propia = patron.test(clave) ? [`${ruta}.${clave}`] : [];
      return [...propia, ...buscarClaves(interno, patron, `${ruta}.${clave}`)];
    });
  }
  return [];
}

export function clavesConCosto(valor: unknown): string[] {
  return buscarClaves(valor, PATRON_COSTO);
}
