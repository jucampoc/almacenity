import type { Rol } from '@almacenity/tipos';

export interface Seccion {
  ruta: string;
  etiqueta: string;
  roles: Rol[];
}

export const SECCIONES: Seccion[] = [
  { ruta: '/productos', etiqueta: 'Productos', roles: ['encargada'] },
  { ruta: '/movimientos', etiqueta: 'Entradas y salidas', roles: ['encargada'] },
  { ruta: '/alertas-stock', etiqueta: 'Alertas de stock', roles: ['encargada'] },
  { ruta: '/ubicaciones', etiqueta: 'Ubicaciones', roles: ['empacador'] },
  { ruta: '/pedidos', etiqueta: 'Pedidos', roles: ['encargada', 'distribuidor'] },
  { ruta: '/empaque', etiqueta: 'Por empacar', roles: ['empacador'] },
  { ruta: '/facturas', etiqueta: 'Facturas', roles: ['encargada'] },
  { ruta: '/devoluciones', etiqueta: 'Devoluciones', roles: ['encargada'] },
  { ruta: '/catalogo', etiqueta: 'Catálogo', roles: ['distribuidor', 'cliente'] },
  { ruta: '/entregas', etiqueta: 'Entregas', roles: ['distribuidor'] },
  { ruta: '/cobros', etiqueta: 'Cobros', roles: ['distribuidor'] },
  { ruta: '/mis-pedidos', etiqueta: 'Mis pedidos', roles: ['cliente'] },
  { ruta: '/reportes', etiqueta: 'Reportes', roles: ['dueno'] },
  { ruta: '/usuarios', etiqueta: 'Usuarios', roles: ['dueno'] },
  { ruta: '/auditoria', etiqueta: 'Auditoría', roles: ['dueno'] },
];

export const ETIQUETAS_ROL: Record<Rol, string> = {
  dueno: 'Dueño',
  encargada: 'Encargada',
  empacador: 'Empacador',
  distribuidor: 'Distribuidor',
  cliente: 'Cliente',
};

export function seccionesPorRol(rol: Rol): Seccion[] {
  if (rol === 'dueno') {
    return SECCIONES;
  }
  return SECCIONES.filter(function (seccion) {
    return seccion.roles.includes(rol);
  });
}
