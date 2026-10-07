export function calcularCambios<T extends object>(base: T, actual: T): Partial<T> {
  const cambios: Partial<T> = {};
  for (const clave of Object.keys(actual) as (keyof T)[]) {
    if (actual[clave] !== base[clave]) {
      cambios[clave] = actual[clave];
    }
  }
  return cambios;
}
