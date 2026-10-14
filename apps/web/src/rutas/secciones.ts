import {
  ArrowLeftRight,
  ChartColumn,
  ClipboardList,
  FileText,
  MapPin,
  PackageOpen,
  ShieldCheck,
  Store,
  Tag,
  Tags,
  TriangleAlert,
  Truck,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { createElement, type ComponentType, type ReactElement } from 'react';
import type { Rol } from '@almacenity/tipos';
import { ContadorAlertas } from '../componentes/inventario/ContadorAlertas';
import { PaginaAlertas } from '../paginas/alertas/PaginaAlertas';
import { PaginaCategorias } from '../paginas/categorias/PaginaCategorias';
import { PaginaMovimientos } from '../paginas/movimientos/PaginaMovimientos';
import { PaginaMiPedido } from '../paginas/pedidos/PaginaMiPedido';
import { PaginaMisPedidos } from '../paginas/pedidos/PaginaMisPedidos';
import { PaginaNuevoPedido } from '../paginas/pedidos/PaginaNuevoPedido';
import { PaginaPedido } from '../paginas/pedidos/PaginaPedido';
import { PaginaPedidos } from '../paginas/pedidos/PaginaPedidos';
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
  etiquetaCorta?: string;
  icono: LucideIcon;
  roles: Rol[];
  enBarra?: Rol[];
  paginas?: PaginaSeccion[];
  Contador?: ComponentType;
  publica?: boolean;
}

export const SECCIONES: Seccion[] = [
  {
    ruta: '/productos',
    etiqueta: 'Productos',
    icono: Tag,
    enBarra: ['encargada'],
    roles: ['encargada'],
    paginas: [
      { elemento: createElement(PaginaProductos) },
      { ruta: 'nuevo', elemento: createElement(PaginaNuevoProducto) },
      { ruta: ':id', elemento: createElement(PaginaProducto) },
    ],
  },
  {
    ruta: '/categorias',
    etiqueta: 'Categorías',
    icono: Tags,
    roles: ['encargada'],
    paginas: [{ elemento: createElement(PaginaCategorias) }],
  },
  {
    ruta: '/movimientos',
    etiqueta: 'Entradas y salidas',
    etiquetaCorta: 'Entradas',
    icono: ArrowLeftRight,
    enBarra: ['encargada'],
    roles: ['encargada'],
    paginas: [{ elemento: createElement(PaginaMovimientos) }],
  },
  {
    ruta: '/alertas-stock',
    etiqueta: 'Alertas de stock',
    etiquetaCorta: 'Alertas',
    icono: TriangleAlert,
    enBarra: ['encargada'],
    roles: ['encargada'],
    paginas: [{ elemento: createElement(PaginaAlertas) }],
    Contador: ContadorAlertas,
  },
  {
    ruta: '/ubicaciones',
    etiqueta: 'Ubicaciones',
    icono: MapPin,
    roles: ['empacador', 'encargada'],
    paginas: [{ elemento: createElement(PaginaUbicaciones) }],
  },
  {
    ruta: '/pedidos',
    etiqueta: 'Pedidos',
    icono: ClipboardList,
    roles: ['encargada', 'distribuidor'],
    enBarra: ['encargada'],
    paginas: [
      { elemento: createElement(PaginaPedidos) },
      { ruta: 'nuevo', elemento: createElement(PaginaNuevoPedido) },
      { ruta: ':numero', elemento: createElement(PaginaPedido) },
    ],
  },
  { ruta: '/empaque', etiqueta: 'Por empacar', icono: PackageOpen, roles: ['empacador'] },
  { ruta: '/facturas', etiqueta: 'Facturas', icono: FileText, roles: ['encargada'] },
  { ruta: '/devoluciones', etiqueta: 'Devoluciones', icono: Undo2, roles: ['encargada'] },
  {
    ruta: '/catalogo',
    etiqueta: 'Catálogo',
    icono: Store,
    roles: ['distribuidor', 'cliente'],
    publica: true,
  },
  { ruta: '/entregas', etiqueta: 'Entregas', icono: Truck, roles: ['distribuidor'] },
  { ruta: '/cobros', etiqueta: 'Cobros', icono: Wallet, roles: ['distribuidor'] },
  {
    ruta: '/mis-pedidos',
    etiqueta: 'Mis pedidos',
    icono: ClipboardList,
    roles: ['cliente'],
    paginas: [
      { elemento: createElement(PaginaMisPedidos) },
      { ruta: ':numero', elemento: createElement(PaginaMiPedido) },
    ],
  },
  {
    ruta: '/reportes',
    etiqueta: 'Reportes',
    icono: ChartColumn,
    roles: ['dueno'],
    enBarra: ['dueno', 'desarrollador'],
  },
  {
    ruta: '/usuarios',
    etiqueta: 'Usuarios',
    icono: Users,
    enBarra: ['dueno', 'desarrollador'],
    roles: ['dueno'],
    paginas: [
      { elemento: createElement(PaginaUsuarios) },
      { ruta: 'nuevo', elemento: createElement(PaginaNuevoUsuario) },
      { ruta: ':id', elemento: createElement(PaginaEditarUsuario) },
    ],
  },
  {
    ruta: '/auditoria',
    etiqueta: 'Auditoría',
    icono: ShieldCheck,
    roles: ['dueno'],
    enBarra: ['dueno', 'desarrollador'],
  },
];

export function veTodasLasSecciones(rol: Rol): boolean {
  return rol === 'dueno' || rol === 'desarrollador';
}

export function seccionesPorRol(rol: Rol): Seccion[] {
  if (veTodasLasSecciones(rol)) {
    return SECCIONES;
  }
  return SECCIONES.filter(function (seccion) {
    return seccion.roles.includes(rol);
  });
}

const MAXIMO_EN_BARRA = 5;

export interface SeccionesBarra {
  enBarra: Seccion[];
  enMas: Seccion[];
}

export function seccionesDeBarra(rol: Rol): SeccionesBarra {
  const secciones = seccionesPorRol(rol);
  if (secciones.length <= MAXIMO_EN_BARRA) {
    return { enBarra: secciones, enMas: [] };
  }
  return {
    enBarra: secciones.filter(function (seccion) {
      return seccion.enBarra?.includes(rol);
    }),
    enMas: secciones.filter(function (seccion) {
      return !seccion.enBarra?.includes(rol);
    }),
  };
}
