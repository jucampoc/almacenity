export const RUTAS_FUERA_DEL_TRABAJADOR: RegExp[] = [/^\/api/];

export function quedaFueraDelTrabajador(ruta: string): boolean {
  return RUTAS_FUERA_DEL_TRABAJADOR.some(function (patron) {
    return patron.test(ruta);
  });
}
