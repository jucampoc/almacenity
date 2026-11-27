import type { ClaseUsuario, Rol, RolAsignado } from './seguridad.js';

export const AMBITOS_PERMISO = ['plataforma', 'dueno', 'cliente', 'negocio'] as const;

export type AmbitoPermiso = (typeof AMBITOS_PERMISO)[number];

export const CLASES_ROL_EMPRESA = ['dueno', 'empleado', 'cliente'] as const;

export type ClaseRolEmpresa = (typeof CLASES_ROL_EMPRESA)[number];

export interface DefinicionPermiso {
  codigo: string;
  nombre: string;
  grupo: string;
  ambito: AmbitoPermiso;
  exclusivoDe?: Rol;
}

export const CATALOGO_PERMISOS = [
  {
    codigo: 'usuarios.gestionar',
    nombre: 'Gestionar usuarios',
    grupo: 'Usuarios',
    ambito: 'dueno',
  },
  {
    codigo: 'roles.administrar',
    nombre: 'Administrar roles',
    grupo: 'Usuarios',
    ambito: 'dueno',
    exclusivoDe: 'dueno',
  },
  {
    codigo: 'permisos.administrar',
    nombre: 'Administrar permisos',
    grupo: 'Usuarios',
    ambito: 'plataforma',
    exclusivoDe: 'desarrollador',
  },
  {
    codigo: 'productos.ver',
    nombre: 'Ver productos y categorías',
    grupo: 'Productos',
    ambito: 'negocio',
  },
  {
    codigo: 'productos.gestionar',
    nombre: 'Crear y editar productos, fotos y precios',
    grupo: 'Productos',
    ambito: 'negocio',
  },
  { codigo: 'costos.ver', nombre: 'Ver costos', grupo: 'Productos', ambito: 'negocio' },
  {
    codigo: 'categorias.gestionar',
    nombre: 'Gestionar categorías',
    grupo: 'Productos',
    ambito: 'negocio',
  },
  {
    codigo: 'ubicaciones.gestionar',
    nombre: 'Asignar ubicaciones',
    grupo: 'Inventario',
    ambito: 'negocio',
  },
  {
    codigo: 'ubicaciones.administrar',
    nombre: 'Crear y editar ubicaciones y cuartos',
    grupo: 'Inventario',
    ambito: 'negocio',
  },
  {
    codigo: 'movimientos.registrar',
    nombre: 'Registrar entradas, salidas y ajustes',
    grupo: 'Inventario',
    ambito: 'negocio',
  },
  {
    codigo: 'movimientos.historial',
    nombre: 'Ver el historial de movimientos',
    grupo: 'Inventario',
    ambito: 'negocio',
  },
  { codigo: 'alertas.ver', nombre: 'Ver alertas de stock', grupo: 'Inventario', ambito: 'negocio' },
  {
    codigo: 'mis_pedidos.crear',
    nombre: 'Hacer pedidos propios',
    grupo: 'Mis pedidos',
    ambito: 'cliente',
    exclusivoDe: 'cliente',
  },
  {
    codigo: 'mis_pedidos.ver',
    nombre: 'Ver mis pedidos',
    grupo: 'Mis pedidos',
    ambito: 'cliente',
    exclusivoDe: 'cliente',
  },
  {
    codigo: 'mis_pedidos.gestionar',
    nombre: 'Editar y cancelar mis pedidos',
    grupo: 'Mis pedidos',
    ambito: 'cliente',
    exclusivoDe: 'cliente',
  },
  {
    codigo: 'clientes.registrar',
    nombre: 'Buscar y registrar clientes',
    grupo: 'Pedidos',
    ambito: 'negocio',
  },
  {
    codigo: 'pedidos.crear_por_cliente',
    nombre: 'Crear pedidos a nombre de un cliente',
    grupo: 'Pedidos',
    ambito: 'negocio',
  },
  {
    codigo: 'pedidos.ver_propios',
    nombre: 'Ver los pedidos que creó',
    grupo: 'Pedidos',
    ambito: 'negocio',
  },
  {
    codigo: 'pedidos.ver_todos',
    nombre: 'Ver todos los pedidos',
    grupo: 'Pedidos',
    ambito: 'negocio',
  },
  {
    codigo: 'pedidos.gestionar_propios',
    nombre: 'Editar y cancelar los pedidos que creó',
    grupo: 'Pedidos',
    ambito: 'negocio',
  },
  {
    codigo: 'pedidos.gestionar_todos',
    nombre: 'Editar y cancelar cualquier pedido',
    grupo: 'Pedidos',
    ambito: 'negocio',
  },
  { codigo: 'facturas.emitir', nombre: 'Emitir facturas', grupo: 'Facturas', ambito: 'negocio' },
  { codigo: 'facturas.ver', nombre: 'Ver facturas', grupo: 'Facturas', ambito: 'negocio' },
  { codigo: 'facturas.anular', nombre: 'Anular facturas', grupo: 'Facturas', ambito: 'negocio' },
  { codigo: 'empaque.gestionar', nombre: 'Empacar pedidos', grupo: 'Operación', ambito: 'negocio' },
  {
    codigo: 'entregas.gestionar',
    nombre: 'Registrar entregas',
    grupo: 'Operación',
    ambito: 'negocio',
  },
  {
    codigo: 'entregas.asignar',
    nombre: 'Asignar pedidos a repartidores',
    grupo: 'Operación',
    ambito: 'negocio',
  },
  { codigo: 'cobros.registrar', nombre: 'Registrar cobros', grupo: 'Operación', ambito: 'negocio' },
  {
    codigo: 'cobros.ver_todos',
    nombre: 'Ver todas las facturas por cobrar',
    grupo: 'Finanzas',
    ambito: 'negocio',
  },
  {
    codigo: 'cobros.registrar_todos',
    nombre: 'Registrar cobros de cualquier factura',
    grupo: 'Finanzas',
    ambito: 'negocio',
  },
  {
    codigo: 'pagos.confirmar',
    nombre: 'Confirmar transferencias',
    grupo: 'Finanzas',
    ambito: 'negocio',
  },
  {
    codigo: 'pagos.resolver_anulados',
    nombre: 'Resolver pagos de facturas anuladas',
    grupo: 'Finanzas',
    ambito: 'negocio',
  },
  {
    codigo: 'devoluciones.gestionar',
    nombre: 'Aprobar devoluciones',
    grupo: 'Operación',
    ambito: 'negocio',
  },
  { codigo: 'reportes.ver', nombre: 'Ver reportes', grupo: 'Dirección', ambito: 'negocio' },
  { codigo: 'auditoria.ver', nombre: 'Ver auditoría', grupo: 'Dirección', ambito: 'negocio' },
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
    'roles.administrar',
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

export function ambitoDe(codigo: string): AmbitoPermiso | null {
  return POR_CODIGO.get(codigo)?.ambito ?? null;
}

export function permisosDelAmbito(ambito: AmbitoPermiso): Permiso[] {
  return PERMISOS.filter(function (permiso) {
    return ambitoDe(permiso) === ambito;
  });
}

export const PERMISOS_OBLIGATORIOS_DUENO: readonly Permiso[] = permisosDelAmbito('dueno');

export const PERMISOS_ROL_CLIENTE: readonly Permiso[] = permisosDelAmbito('cliente');

const AMBITOS_POR_CLASE: Record<ClaseRolEmpresa, readonly AmbitoPermiso[]> = {
  dueno: ['dueno', 'negocio'],
  empleado: ['negocio'],
  cliente: ['cliente'],
};

export function permisoAsignableAClase(codigo: string, clase: ClaseRolEmpresa): boolean {
  const ambito = ambitoDe(codigo);
  return ambito !== null && AMBITOS_POR_CLASE[clase].includes(ambito);
}

export function calcularPermisosDeRol(
  clase: ClaseUsuario,
  permisosDelRol: readonly string[],
): Permiso[] {
  if (clase === 'desarrollador') {
    return [...PERMISOS];
  }
  const asignados = new Set<string>(permisosDelRol);
  if (clase === 'dueno') {
    for (const permiso of PERMISOS_OBLIGATORIOS_DUENO) {
      asignados.add(permiso);
    }
  }
  return PERMISOS.filter(function (permiso) {
    return asignados.has(permiso) && permisoAsignableAClase(permiso, clase);
  });
}

export interface RolEmpresa {
  id: number;
  nombre: string;
  clase: ClaseRolEmpresa;
  protegido: boolean;
  predeterminado: boolean;
  permisos: Permiso[];
  usuariosActivos: number;
  usuariosInactivos: number;
  version: string;
}

export interface SolicitudCrearRol {
  nombre: string;
  permisos: string[];
}

export interface SolicitudActualizarRol {
  nombre?: string;
  permisos?: string[];
  versionEsperada: string;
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
  ambito: AmbitoPermiso;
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
  rolAsignado: RolAsignado | null;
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
