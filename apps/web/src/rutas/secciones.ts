import { createElement, type ReactElement } from 'react';
import type { Rol } from '@almacenity/tipos';
import { PaginaEnConstruccion } from '../paginas/PaginaEnConstruccion';
import { PaginaProductos } from '../paginas/productos/PaginaProductos';
import { PaginaEditarUsuario } from '../paginas/usuarios/PaginaEditarUsuario';
import { PaginaNuevoUsuario } from '../paginas/usuarios/PaginaNuevoUsuario';
import { PaginaUsuarios } from '../paginas/usuarios/PaginaUsuarios';

export interface PaginaSeccion {
  ruta?: string;
  elemento: ReactElement;
}

export interface Seccion {
  ruta: string;
  etiqueta: string;
  roles: Rol[];
  paginas?: PaginaSeccion[];
}

export const SECCIONES: Seccion[] = [
  {
    ruta: '/productos',
    etiqueta: 'Productos',
    roles: ['encargada'],
    paginas: [
      { elemento: createElement(PaginaProductos) },
      {
        ruta: 'nuevo',
        elemento: createElement(PaginaEnConstruccion, { titulo: 'Nuevo producto' }),
      },
      { ruta: ':id', elemento: createElement(PaginaEnConstruccion, { titulo: 'Producto' }) },
    ],
  },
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
  {
    ruta: '/usuarios',
    etiqueta: 'Usuarios',
    roles: ['dueno'],
    paginas: [
      { elemento: createElement(PaginaUsuarios) },
      { ruta: 'nuevo', elemento: createElement(PaginaNuevoUsuario) },
      { ruta: ':id', elemento: createElement(PaginaEditarUsuario) },
    ],
  },
  { ruta: '/auditoria', etiqueta: 'Auditoría', roles: ['dueno'] },
];

export function seccionesPorRol(rol: Rol): Seccion[] {
  if (rol === 'dueno') {
    return SECCIONES;
  }
  return SECCIONES.filter(function (seccion) {
    return seccion.roles.includes(rol);
  });
}
