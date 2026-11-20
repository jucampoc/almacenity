import type { Rol } from './seguridad.js';

export interface DefinicionPermiso {
  codigo: string;
  nombre: string;
  grupo: string;
  exclusivoDe?: Rol;
}

export const CATALOGO_PERMISOS = [
  { codigo: 'usuarios.gestionar', nombre: 'Gestionar usuarios', grupo: 'Usuarios' },
  {
    codigo: 'permisos.administrar',
    nombre: 'Administrar permisos',
    grupo: 'Usuarios',
    exclusivoDe: 'desarrollador',
  },
  { codigo: 'productos.ver', nombre: 'Ver productos y categorías', grupo: 'Productos' },
  {
    codigo: 'productos.gestionar',
    nombre: 'Crear y editar productos, fotos y precios',
    grupo: 'Productos',
  },
  { codigo: 'costos.ver', nombre: 'Ver costos', grupo: 'Productos' },
  { codigo: 'categorias.gestionar', nombre: 'Gestionar categorías', grupo: 'Productos' },
  { codigo: 'ubicaciones.gestionar', nombre: 'Asignar ubicaciones', grupo: 'Inventario' },
  {
    codigo: 'ubicaciones.administrar',
    nombre: 'Crear y editar ubicaciones y cuartos',
    grupo: 'Inventario',
  },
  {
    codigo: 'movimientos.registrar',
    nombre: 'Registrar entradas, salidas y ajustes',
    grupo: 'Inventario',
  },
  {
    codigo: 'movimientos.historial',
    nombre: 'Ver el historial de movimientos',
    grupo: 'Inventario',
  },
  { codigo: 'alertas.ver', nombre: 'Ver alertas de stock', grupo: 'Inventario' },
  {
    codigo: 'mis_pedidos.crear',
    nombre: 'Hacer pedidos propios',
    grupo: 'Mis pedidos',
    exclusivoDe: 'cliente',
  },
  {
    codigo: 'mis_pedidos.ver',
    nombre: 'Ver mis pedidos',
    grupo: 'Mis pedidos',
    exclusivoDe: 'cliente',
  },
  {
    codigo: 'mis_pedidos.gestionar',
    nombre: 'Editar y cancelar mis pedidos',
    grupo: 'Mis pedidos',
    exclusivoDe: 'cliente',
  },
  { codigo: 'clientes.registrar', nombre: 'Buscar y registrar clientes', grupo: 'Pedidos' },
  {
    codigo: 'pedidos.crear_por_cliente',
    nombre: 'Crear pedidos a nombre de un cliente',
    grupo: 'Pedidos',
  },
  { codigo: 'pedidos.ver_propios', nombre: 'Ver los pedidos que creó', grupo: 'Pedidos' },
  { codigo: 'pedidos.ver_todos', nombre: 'Ver todos los pedidos', grupo: 'Pedidos' },
  {
    codigo: 'pedidos.gestionar_propios',
    nombre: 'Editar y cancelar los pedidos que creó',
    grupo: 'Pedidos',
  },
  {
    codigo: 'pedidos.gestionar_todos',
    nombre: 'Editar y cancelar cualquier pedido',
    grupo: 'Pedidos',
  },
  { codigo: 'facturas.emitir', nombre: 'Emitir facturas', grupo: 'Facturas' },
  { codigo: 'facturas.ver', nombre: 'Ver facturas', grupo: 'Facturas' },
  { codigo: 'facturas.anular', nombre: 'Anular facturas', grupo: 'Facturas' },
  { codigo: 'empaque.gestionar', nombre: 'Empacar pedidos', grupo: 'Operación' },
  { codigo: 'entregas.gestionar', nombre: 'Registrar entregas', grupo: 'Operación' },
  { codigo: 'entregas.asignar', nombre: 'Asignar pedidos a repartidores', grupo: 'Operación' },
  { codigo: 'cobros.registrar', nombre: 'Registrar cobros', grupo: 'Operación' },
  { codigo: 'cobros.ver_todos', nombre: 'Ver todas las facturas por cobrar', grupo: 'Finanzas' },
  {
    codigo: 'cobros.registrar_todos',
    nombre: 'Registrar cobros de cualquier factura',
    grupo: 'Finanzas',
  },
  { codigo: 'pagos.confirmar', nombre: 'Confirmar transferencias', grupo: 'Finanzas' },
  { codigo: 'cuadres.registrar', nombre: 'Registrar cuadres de efectivo', grupo: 'Finanzas' },
  {
    codigo: 'pagos.resolver_anulados',
    nombre: 'Resolver pagos de facturas anuladas',
    grupo: 'Finanzas',
  },
  { codigo: 'devoluciones.gestionar', nombre: 'Aprobar devoluciones', grupo: 'Operación' },
  { codigo: 'reportes.ver', nombre: 'Ver reportes', grupo: 'Dirección' },
  { codigo: 'auditoria.ver', nombre: 'Ver auditoría', grupo: 'Dirección' },
] as const satisfies readonly DefinicionPermiso[];

export type Permiso = (typeof CATALOGO_PERMISOS)[number]['codigo'];

export const PERMISOS: readonly Permiso[] = CATALOGO_PERMISOS.map(function (definicion) {
  return definicion.codigo;
});

export type TipoPermisoUsuario = 'concedido' | 'quitado';

export interface AjustePermisoUsuario {
  permiso: string;
  tipo: TipoPermisoUsuario;
}

export const PERMISOS_POR_ROL: Record<Rol, readonly Permiso[]> = {
  desarrollador: PERMISOS,
  dueno: [
    'usuarios.gestionar',
    'productos.ver',
    'productos.gestionar',
    'costos.ver',
    'ubicaciones.administrar',
    'movimientos.historial',
    'alertas.ver',
    'pedidos.ver_todos',
    'pedidos.gestionar_todos',
    'facturas.emitir',
    'facturas.ver',
    'facturas.anular',
    'entregas.asignar',
    'cobros.ver_todos',
    'cobros.registrar_todos',
    'pagos.confirmar',
    'cuadres.registrar',
    'pagos.resolver_anulados',
    'reportes.ver',
    'auditoria.ver',
  ],
  encargada: [
    'productos.ver',
    'productos.gestionar',
    'costos.ver',
    'categorias.gestionar',
    'ubicaciones.gestionar',
    'ubicaciones.administrar',
    'movimientos.registrar',
    'movimientos.historial',
    'alertas.ver',
    'clientes.registrar',
    'pedidos.crear_por_cliente',
    'pedidos.ver_todos',
    'pedidos.gestionar_todos',
    'facturas.emitir',
    'facturas.ver',
    'facturas.anular',
    'entregas.asignar',
    'cobros.ver_todos',
    'cobros.registrar_todos',
    'pagos.confirmar',
    'cuadres.registrar',
    'pagos.resolver_anulados',
    'devoluciones.gestionar',
  ],
  empacador: ['productos.ver', 'ubicaciones.gestionar', 'empaque.gestionar'],
  distribuidor: [
    'clientes.registrar',
    'pedidos.crear_por_cliente',
    'pedidos.ver_propios',
    'pedidos.gestionar_propios',
    'entregas.gestionar',
    'cobros.registrar',
  ],
  cliente: ['mis_pedidos.crear', 'mis_pedidos.ver', 'mis_pedidos.gestionar'],
};

const POR_CODIGO = new Map<string, DefinicionPermiso>(
  CATALOGO_PERMISOS.map(function (definicion) {
    return [definicion.codigo, definicion] as const;
  }),
);

export function esPermiso(codigo: string): codigo is Permiso {
  return POR_CODIGO.has(codigo);
}

export function permisoConcedibleA(codigo: string, rol: Rol): boolean {
  const definicion = POR_CODIGO.get(codigo);
  if (!definicion) {
    return false;
  }
  return definicion.exclusivoDe === undefined || definicion.exclusivoDe === rol;
}

export function calcularPermisosEfectivos(
  rol: Rol,
  ajustes: readonly AjustePermisoUsuario[],
): Permiso[] {
  if (rol === 'desarrollador') {
    return [...PERMISOS];
  }
  const efectivos = new Set<Permiso>(PERMISOS_POR_ROL[rol]);
  for (const ajuste of ajustes) {
    if (!esPermiso(ajuste.permiso)) {
      continue;
    }
    if (ajuste.tipo === 'quitado') {
      efectivos.delete(ajuste.permiso);
    } else if (permisoConcedibleA(ajuste.permiso, rol)) {
      efectivos.add(ajuste.permiso);
    }
  }
  return PERMISOS.filter(function (permiso) {
    return efectivos.has(permiso);
  });
}

export interface PermisoCatalogo {
  codigo: Permiso;
  nombre: string;
  grupo: string;
  exclusivoDe: Rol | null;
  rolesPorDefecto: Rol[];
}

export type CatalogoPermisos = PermisoCatalogo[];

export interface AsignadorPermiso {
  id: number;
  nombre: string;
}

export interface AjustePermisoDetalle {
  permiso: string;
  tipo: TipoPermisoUsuario;
  asignadoPor: AsignadorPermiso;
  fecha: string;
}

export interface PermisosUsuario {
  usuarioId: number;
  rol: Rol;
  efectivos: Permiso[];
  porDefecto: Permiso[];
  ajustes: AjustePermisoDetalle[];
}

export const ACCIONES_PERMISO_USUARIO = ['conceder', 'quitar', 'restablecer'] as const;

export type AccionPermisoUsuario = (typeof ACCIONES_PERMISO_USUARIO)[number];

export interface ReferenciaUsuario {
  id: number;
  nombre: string;
}

export interface EntradaHistorialPermisos {
  id: number;
  usuario: ReferenciaUsuario;
  permiso: string;
  accion: AccionPermisoUsuario;
  fecha: string;
  realizadoPor: ReferenciaUsuario;
}

export interface FiltroHistorialPermisos {
  pagina?: number;
  porPagina?: number;
}

export interface PaginaHistorialPermisos {
  entradas: EntradaHistorialPermisos[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export const ESTADOS_PERMISO_USUARIO = ['concedido', 'quitado', 'por_defecto'] as const;

export type EstadoPermisoUsuario = (typeof ESTADOS_PERMISO_USUARIO)[number];

export interface SolicitudCambiarPermiso {
  estado: EstadoPermisoUsuario;
}
