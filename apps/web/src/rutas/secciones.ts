import { createElement, type ComponentType, type ReactElement } from 'react';
import type { Rol } from '@almacenity/tipos';
import { ContadorAlertas } from '../componentes/inventario/ContadorAlertas';
import { PaginaAlertas } from '../paginas/alertas/PaginaAlertas';
import { PaginaMovimientos } from '../paginas/movimientos/PaginaMovimientos';
import { PaginaNuevoProducto } from '../paginas/productos/PaginaNuevoProducto';
import { PaginaProducto } from '../paginas/productos/PaginaProducto';
import { PaginaProductos } from '../paginas/productos/PaginaProductos';
import { PaginaUbicaciones } from '../paginas/ubicaciones/PaginaUbicaciones';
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
  Contador?: ComponentType;
  publica?: boolean;
}

export const SECCIONES: Seccion[] = [
  {
    ruta: '/productos',
    etiqueta: 'Productos',
    roles: ['encargada'],
    paginas: [
      { elemento: createElement(PaginaProductos) },
      { ruta: 'nuevo', elemento: createElement(PaginaNuevoProducto) },
      { ruta: ':id', elemento: createElement(PaginaProducto) },
    ],
  },
  {
    ruta: '/movimientos',
    etiqueta: 'Entradas y salidas',
    roles: ['encargada'],
    paginas: [{ elemento: createElement(PaginaMovimientos) }],
  },
  {
    ruta: '/alertas-stock',
    etiqueta: 'Alertas de stock',
    roles: ['encargada'],
    paginas: [{ elemento: createElement(PaginaAlertas) }],
    Contador: ContadorAlertas,
  },
  {
    ruta: '/ubicaciones',
    etiqueta: 'Ubicaciones',
    roles: ['empacador', 'encargada'],
    paginas: [{ elemento: createElement(PaginaUbicaciones) }],
  },
  { ruta: '/pedidos', etiqueta: 'Pedidos', roles: ['encargada', 'distribuidor'] },
  { ruta: '/empaque', etiqueta: 'Por empacar', roles: ['empacador'] },
  { ruta: '/facturas', etiqueta: 'Facturas', roles: ['encargada'] },
  { ruta: '/devoluciones', etiqueta: 'Devoluciones', roles: ['encargada'] },
  { ruta: '/catalogo', etiqueta: 'Catálogo', roles: ['distribuidor', 'cliente'], publica: true },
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
