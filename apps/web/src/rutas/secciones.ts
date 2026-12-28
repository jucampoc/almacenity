import {
  ArrowLeftRight,
  ChartColumn,
  ClipboardList,
  Contact,
  FileText,
  MapPin,
  LockKeyhole,
  Mail,
  MonitorSmartphone,
  PackageOpen,
  RectangleEllipsis,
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
import type { ClaseUsuario, PerfilUsuario, Permiso } from '@almacenity/tipos';
import { ContadorAlertas } from '../componentes/inventario/ContadorAlertas';
import { ContadorPedidos } from '../componentes/pedidos/ContadorPedidos';
import { PaginaAlertas } from '../paginas/alertas/PaginaAlertas';
import { PaginaCategorias } from '../paginas/categorias/PaginaCategorias';
import { PaginaClientes } from '../paginas/clientes/PaginaClientes';
import { PaginaEditarCliente } from '../paginas/clientes/PaginaEditarCliente';
import { PaginaNuevoCliente } from '../paginas/clientes/PaginaNuevoCliente';
import {
  PaginaCobros,
  RedireccionFacturasCobros,
  RedireccionTransferenciasCobros,
  RedireccionVistaRetiradaCobros,
} from '../paginas/cobros/PaginaCobros';
import { VISTAS_COBROS, VISTAS_RETIRADAS_COBROS } from '../paginas/cobros/vistas';
import { PaginaEmpaque } from '../paginas/empaque/PaginaEmpaque';
import { PaginaFactura } from '../paginas/facturas/PaginaFactura';
import { PaginaFacturas } from '../paginas/facturas/PaginaFacturas';
import { PaginaMovimientos } from '../paginas/movimientos/PaginaMovimientos';
import { PaginaMiPedido } from '../paginas/pedidos/PaginaMiPedido';
import { PaginaMisPedidos } from '../paginas/pedidos/PaginaMisPedidos';
import { PaginaNuevoPedido } from '../paginas/pedidos/PaginaNuevoPedido';
import { PaginaPedido } from '../paginas/pedidos/PaginaPedido';
import { PaginaPedidos } from '../paginas/pedidos/PaginaPedidos';
import { PaginaReportes } from '../paginas/reportes/PaginaReportes';
import { PaginaDevolucion } from '../paginas/devoluciones/PaginaDevolucion';
import { PaginaEntregas } from '../paginas/entregas/PaginaEntregas';
import { PaginaDevoluciones } from '../paginas/devoluciones/PaginaDevoluciones';
import { PaginaEditarEmpleado } from '../paginas/empleados/PaginaEditarEmpleado';
import { PaginaEmpleados } from '../paginas/empleados/PaginaEmpleados';
import { PaginaInvitarEmpleado } from '../paginas/empleados/PaginaInvitarEmpleado';
import { PaginaNuevoProducto } from '../paginas/productos/PaginaNuevoProducto';
import { PaginaProducto } from '../paginas/productos/PaginaProducto';
import { PaginaProductos } from '../paginas/productos/PaginaProductos';
import { PaginaUbicaciones } from '../paginas/ubicaciones/PaginaUbicaciones';
import { PaginaEditarUsuario } from '../paginas/usuarios/PaginaEditarUsuario';
import { PaginaNuevoUsuario } from '../paginas/usuarios/PaginaNuevoUsuario';
import { PaginaUsuarios } from '../paginas/usuarios/PaginaUsuarios';
import { PaginaRol } from '../paginas/roles/PaginaRol';
import { PaginaRoles } from '../paginas/roles/PaginaRoles';
import { cumpleRequisito, type RequisitoAcceso } from '../sesion/permisos';

export interface PaginaSeccion {
  ruta?: string;
  elemento: ReactElement;
  permisos?: Permiso[];
  soloClase?: ClaseUsuario;
}

export interface EntradaSeccion {
  ruta: string;
  permisos: Permiso[];
}

export type GrupoSecciones = 'inventario' | 'ventas' | 'finanzas' | 'administracion' | 'cuenta';

export const GRUPOS_SECCIONES: { id: GrupoSecciones; titulo: string }[] = [
  { id: 'inventario', titulo: 'Inventario' },
  { id: 'ventas', titulo: 'Ventas' },
  { id: 'finanzas', titulo: 'Finanzas' },
  { id: 'administracion', titulo: 'Administración' },
  { id: 'cuenta', titulo: 'Tu cuenta' },
];

export interface Seccion extends RequisitoAcceso {
  ruta: string;
  grupo: GrupoSecciones;
  entradas?: EntradaSeccion[];
  etiqueta: string;
  etiquetaCorta?: string;
  icono: LucideIcon;
  permisos: Permiso[];
  enBarra?: ClaseUsuario[];
  paginas?: PaginaSeccion[];
  Contador?: ComponentType;
  publica?: boolean;
}

const PERMISOS_SECCION_COBROS: Permiso[] = [
  'cobros.registrar',
  'cobros.ver_todos',
  'pagos.confirmar',
];

export const SECCION_SEGURIDAD_CUENTA: Seccion = {
  ruta: '/seguridad-de-la-cuenta',
  grupo: 'cuenta',
  etiqueta: 'Seguridad de la cuenta',
  icono: LockKeyhole,
  permisos: [],
};

export const SECCION_CORREO_ACCESO: Seccion = {
  ruta: '/correo-de-acceso',
  grupo: 'cuenta',
  etiqueta: 'Correo de acceso',
  icono: Mail,
  permisos: [],
};

export const SECCION_CONTRASENA: Seccion = {
  ruta: '/cambiar-contrasena',
  grupo: 'cuenta',
  etiqueta: 'Contraseña',
  icono: RectangleEllipsis,
  permisos: [],
};

export const SECCION_MIS_SESIONES: Seccion = {
  ruta: '/mis-sesiones',
  grupo: 'cuenta',
  etiqueta: 'Mis sesiones',
  icono: MonitorSmartphone,
  permisos: [],
};

export const SECCIONES: Seccion[] = [
  {
    ruta: '/productos',
    grupo: 'inventario',
    etiqueta: 'Productos',
    icono: Tag,
    enBarra: ['empleado'],
    permisos: ['productos.ver', 'productos.gestionar'],
    entradas: [
      { ruta: '/productos', permisos: ['productos.ver'] },
      { ruta: '/productos/nuevo', permisos: ['productos.gestionar'] },
    ],
    paginas: [
      { elemento: createElement(PaginaProductos), permisos: ['productos.ver'] },
      {
        ruta: 'nuevo',
        elemento: createElement(PaginaNuevoProducto),
        permisos: ['productos.gestionar'],
      },
      { ruta: ':id', elemento: createElement(PaginaProducto), permisos: ['productos.ver'] },
    ],
  },
  {
    ruta: '/categorias',
    grupo: 'inventario',
    etiqueta: 'Categorías',
    icono: Tags,
    permisos: ['categorias.gestionar'],
    paginas: [{ elemento: createElement(PaginaCategorias) }],
  },
  {
    ruta: '/movimientos',
    grupo: 'inventario',
    etiqueta: 'Entradas y salidas',
    etiquetaCorta: 'Entradas',
    icono: ArrowLeftRight,
    enBarra: ['empleado'],
    permisos: ['movimientos.registrar'],
    paginas: [{ elemento: createElement(PaginaMovimientos) }],
  },
  {
    ruta: '/alertas-stock',
    grupo: 'inventario',
    etiqueta: 'Alertas de stock',
    etiquetaCorta: 'Alertas',
    icono: TriangleAlert,
    enBarra: ['empleado'],
    permisos: ['alertas.ver'],
    paginas: [{ elemento: createElement(PaginaAlertas) }],
    Contador: ContadorAlertas,
  },
  {
    ruta: '/ubicaciones',
    grupo: 'inventario',
    etiqueta: 'Ubicaciones',
    icono: MapPin,
    permisos: ['ubicaciones.gestionar', 'ubicaciones.administrar'],
    paginas: [{ elemento: createElement(PaginaUbicaciones) }],
  },
  {
    ruta: '/pedidos',
    grupo: 'ventas',
    etiqueta: 'Pedidos',
    icono: ClipboardList,
    permisos: [
      'pedidos.crear_por_cliente',
      'pedidos.ver_todos',
      'pedidos.ver_propios',
      'pedidos.gestionar_todos',
      'pedidos.gestionar_propios',
    ],
    enBarra: ['empleado'],
    paginas: [
      { elemento: createElement(PaginaPedidos) },
      {
        ruta: 'nuevo',
        elemento: createElement(PaginaNuevoPedido),
        permisos: ['pedidos.crear_por_cliente'],
      },
      { ruta: ':numero', elemento: createElement(PaginaPedido) },
    ],
    Contador: ContadorPedidos,
  },
  {
    ruta: '/empaque',
    grupo: 'ventas',
    etiqueta: 'Por empacar',
    icono: PackageOpen,
    permisos: ['empaque.gestionar'],
    paginas: [{ elemento: createElement(PaginaEmpaque) }],
  },
  {
    ruta: '/facturas',
    grupo: 'finanzas',
    etiqueta: 'Facturas',
    icono: FileText,
    permisos: ['facturas.ver'],
    paginas: [
      { elemento: createElement(PaginaFacturas) },
      { ruta: ':numero', elemento: createElement(PaginaFactura) },
    ],
  },
  {
    ruta: '/devoluciones',
    grupo: 'ventas',
    etiqueta: 'Devoluciones',
    icono: Undo2,
    permisos: ['devoluciones.gestionar'],
    paginas: [
      { elemento: createElement(PaginaDevoluciones) },
      { ruta: ':id', elemento: createElement(PaginaDevolucion) },
    ],
  },
  {
    ruta: '/catalogo',
    grupo: 'ventas',
    etiqueta: 'Catálogo',
    icono: Store,
    permisos: ['mis_pedidos.crear', 'pedidos.crear_por_cliente'],
    publica: true,
  },
  {
    ruta: '/entregas',
    grupo: 'ventas',
    etiqueta: 'Entregas',
    icono: Truck,
    permisos: ['entregas.gestionar', 'entregas.asignar'],
    paginas: [{ elemento: createElement(PaginaEntregas) }],
  },
  {
    ruta: '/cobros',
    grupo: 'finanzas',
    etiqueta: 'Cobros',
    icono: Wallet,
    permisos: PERMISOS_SECCION_COBROS,
    paginas: [
      {
        permisos: PERMISOS_SECCION_COBROS,
        elemento: createElement(PaginaCobros, { vista: 'facturas', inicio: true }),
      },
      { ruta: 'facturas', elemento: createElement(RedireccionFacturasCobros) },
      { ruta: 'transferencias', elemento: createElement(RedireccionTransferenciasCobros) },
      ...VISTAS_RETIRADAS_COBROS.map(function (ruta) {
        return { ruta, elemento: createElement(RedireccionVistaRetiradaCobros) };
      }),
      ...VISTAS_COBROS.filter(function (definicion) {
        return definicion.vista !== 'facturas';
      }).map(function (definicion) {
        return {
          ruta: definicion.vista,
          permisos: definicion.permisos,
          elemento: createElement(PaginaCobros, { vista: definicion.vista }),
        };
      }),
    ],
  },
  {
    ruta: '/mis-pedidos',
    grupo: 'ventas',
    etiqueta: 'Mis pedidos',
    icono: ClipboardList,
    soloClase: 'cliente',
    permisos: ['mis_pedidos.ver', 'mis_pedidos.gestionar'],
    paginas: [
      { elemento: createElement(PaginaMisPedidos) },
      { ruta: ':numero', elemento: createElement(PaginaMiPedido) },
    ],
  },
  {
    ruta: '/reportes',
    grupo: 'finanzas',
    etiqueta: 'Reportes',
    icono: ChartColumn,
    permisos: ['reportes.ver'],
    enBarra: ['dueno'],
    paginas: [
      { elemento: createElement(PaginaReportes, { seccion: 'resumen' }) },
      { ruta: 'facturacion', elemento: createElement(PaginaReportes, { seccion: 'facturacion' }) },
      { ruta: 'productos', elemento: createElement(PaginaReportes, { seccion: 'productos' }) },
    ],
  },
  {
    ruta: '/usuarios',
    grupo: 'administracion',
    etiqueta: 'Usuarios',
    icono: Users,
    enBarra: ['dueno'],
    permisos: ['usuarios.gestionar'],
    paginas: [
      { elemento: createElement(PaginaUsuarios) },
      { ruta: 'nuevo', elemento: createElement(PaginaNuevoUsuario), soloClase: 'dueno' },
      {
        ruta: 'roles',
        elemento: createElement(PaginaRoles),
        permisos: ['roles.administrar'],
        soloClase: 'dueno',
      },
      {
        ruta: 'roles/nuevo',
        elemento: createElement(PaginaRol),
        permisos: ['roles.administrar'],
        soloClase: 'dueno',
      },
      {
        ruta: 'roles/:id',
        elemento: createElement(PaginaRol),
        permisos: ['roles.administrar'],
        soloClase: 'dueno',
      },
      { ruta: ':id', elemento: createElement(PaginaEditarUsuario) },
    ],
  },
  {
    ruta: '/clientes',
    grupo: 'ventas',
    etiqueta: 'Clientes',
    icono: Contact,
    permisos: ['clientes.gestionar'],
    paginas: [
      { elemento: createElement(PaginaClientes) },
      { ruta: 'nuevo', elemento: createElement(PaginaNuevoCliente) },
      { ruta: ':id', elemento: createElement(PaginaEditarCliente) },
    ],
  },
  {
    ruta: '/empleados',
    grupo: 'administracion',
    etiqueta: 'Empleados',
    icono: Users,
    soloClase: 'empleado',
    permisos: ['empleados.gestionar'],
    paginas: [
      { elemento: createElement(PaginaEmpleados) },
      { ruta: 'nuevo', elemento: createElement(PaginaInvitarEmpleado) },
      { ruta: ':id', elemento: createElement(PaginaEditarEmpleado) },
    ],
  },
  {
    ruta: '/auditoria',
    grupo: 'administracion',
    etiqueta: 'Auditoría',
    icono: ShieldCheck,
    permisos: ['auditoria.ver'],
    enBarra: ['dueno'],
  },
];

export function rutaDeEntrada(seccion: Seccion, usuario: PerfilUsuario): string {
  const entrada = seccion.entradas?.find(function (opcion) {
    return cumpleRequisito(usuario, opcion);
  });
  return entrada ? entrada.ruta : seccion.ruta;
}

export function seccionesVisibles(usuario: PerfilUsuario): Seccion[] {
  return SECCIONES.filter(function (seccion) {
    return cumpleRequisito(usuario, seccion);
  }).map(function (seccion) {
    return seccion.entradas ? { ...seccion, ruta: rutaDeEntrada(seccion, usuario) } : seccion;
  });
}

const MAXIMO_EN_BARRA = 5;

export interface SeccionesBarra {
  enBarra: Seccion[];
  enMas: Seccion[];
}

export function seccionesDeBarra(usuario: PerfilUsuario): SeccionesBarra {
  const secciones = seccionesVisibles(usuario);
  if (secciones.length <= MAXIMO_EN_BARRA) {
    return { enBarra: secciones, enMas: [] };
  }
  const preferidas = secciones.filter(function (seccion) {
    return seccion.enBarra?.includes(usuario.clase);
  });
  const enBarra = (preferidas.length > 0 ? preferidas : secciones).slice(0, MAXIMO_EN_BARRA - 1);
  return {
    enBarra,
    enMas: secciones.filter(function (seccion) {
      return !enBarra.includes(seccion);
    }),
  };
}
