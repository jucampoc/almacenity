import type { Rol } from '@almacenity/tipos';
import { SECCIONES, seccionesPorRol } from './secciones';

const ESPERADAS: Record<Exclude<Rol, 'dueno'>, string[]> = {
  encargada: [
    '/productos',
    '/movimientos',
    '/alertas-stock',
    '/ubicaciones',
    '/pedidos',
    '/facturas',
    '/devoluciones',
  ],
  empacador: ['/ubicaciones', '/empaque'],
  distribuidor: ['/pedidos', '/catalogo', '/entregas', '/cobros'],
  cliente: ['/catalogo', '/mis-pedidos'],
};

function rutasDe(rol: Rol): string[] {
  return seccionesPorRol(rol).map(function (seccion) {
    return seccion.ruta;
  });
}

describe('seccionesPorRol', function () {
  it.each(Object.entries(ESPERADAS))(
    '%s recibe exactamente sus secciones',
    function (rol: string, rutas: string[]) {
      expect(rutasDe(rol as Rol)).toEqual(rutas);
    },
  );

  it('el dueño recibe las 15 secciones sin duplicados', function () {
    const rutas = rutasDe('dueno');

    expect(rutas).toHaveLength(15);
    expect(new Set(rutas).size).toBe(15);
    expect(rutas).toEqual(
      SECCIONES.map(function (seccion) {
        return seccion.ruta;
      }),
    );
  });

  it('la encargada tiene 7 secciones y Ubicaciones la ven el empacador y la encargada, no el distribuidor', function () {
    expect(rutasDe('encargada')).toHaveLength(7);
    expect(rutasDe('empacador')).toContain('/ubicaciones');
    expect(rutasDe('encargada')).toContain('/ubicaciones');
    expect(rutasDe('distribuidor')).not.toContain('/ubicaciones');
  });
});
