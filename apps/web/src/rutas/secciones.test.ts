import type { Rol } from '@almacenity/tipos';
import { SECCIONES, seccionesDeBarra, seccionesPorRol } from './secciones';

const ESPERADAS: Record<Exclude<Rol, 'dueno' | 'desarrollador'>, string[]> = {
  encargada: [
    '/productos',
    '/categorias',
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

  it('el dueño recibe las 16 secciones sin duplicados', function () {
    const rutas = rutasDe('dueno');

    expect(rutas).toHaveLength(16);
    expect(new Set(rutas).size).toBe(16);
    expect(rutas).toEqual(
      SECCIONES.map(function (seccion) {
        return seccion.ruta;
      }),
    );
  });

  it('el desarrollador recibe las mismas secciones y la misma barra que el dueño', function () {
    expect(rutasDe('desarrollador')).toEqual(rutasDe('dueno'));
    expect(
      seccionesDeBarra('desarrollador').enBarra.map(function (seccion) {
        return seccion.ruta;
      }),
    ).toEqual(
      seccionesDeBarra('dueno').enBarra.map(function (seccion) {
        return seccion.ruta;
      }),
    );
  });

  it('la encargada tiene 8 secciones y Ubicaciones la ven el empacador y la encargada, no el distribuidor', function () {
    expect(rutasDe('encargada')).toHaveLength(8);
    expect(rutasDe('empacador')).toContain('/ubicaciones');
    expect(rutasDe('encargada')).toContain('/ubicaciones');
    expect(rutasDe('distribuidor')).not.toContain('/ubicaciones');
  });

  it('Categorías es solo de la encargada (y del dueño) y va en "Más", no en la barra', function () {
    const categorias = SECCIONES.find(function (seccion) {
      return seccion.ruta === '/categorias';
    });

    expect(categorias).toMatchObject({ etiqueta: 'Categorías', roles: ['encargada'] });
    expect(categorias?.enBarra).toBeUndefined();
    expect(rutasDe('dueno')).toContain('/categorias');
    for (const rol of ['empacador', 'distribuidor', 'cliente'] as const) {
      expect(rutasDe(rol)).not.toContain('/categorias');
    }
  });
});
