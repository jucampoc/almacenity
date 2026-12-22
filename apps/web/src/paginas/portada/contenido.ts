import type { EstadoPedido } from '@almacenity/tipos';
import { ClipboardList, Store, Tag, Wallet, type LucideIcon } from 'lucide-react';
import { RUTA_PLANES } from './sitio';

export interface ContactoComercial {
  canal: 'whatsapp' | 'correo';
  destino: string;
}

export const PERFIL_PROFESIONAL = {
  nombre: 'Julian Campo',
  linkedin: 'https://www.linkedin.com/in/jucampoc/',
};

export const CONTACTO_COMERCIAL: ContactoComercial | null = null;

export const DESCRIPCION_PORTADA =
  'Almacenity es un sistema web para bodegas: inventario, catálogo, pedidos, facturación interna, entregas y cobros en un solo lugar.';

export interface EnlaceSeccion {
  destino: string;
  etiqueta: string;
}

export const ENLACES_SECCIONES: EnlaceSeccion[] = [
  { destino: '#que-es', etiqueta: 'Qué es' },
  { destino: '#recorrido', etiqueta: 'Cómo funciona' },
  { destino: '#funciones', etiqueta: 'Funciones' },
  { destino: '#contratar', etiqueta: 'Cómo contratar' },
  { destino: RUTA_PLANES, etiqueta: 'Planes' },
];

export interface CambioDeTrabajo {
  antes: string;
  ahora: string;
}

export const CAMBIOS_DE_TRABAJO: CambioDeTrabajo[] = [
  {
    antes: 'Fotos de productos reenviadas por chat',
    ahora: 'Un catálogo con enlace público, precio vigente y unidades disponibles.',
  },
  {
    antes: 'Pedidos sueltos entre mensajes',
    ahora: 'Cada pedido tiene número, cliente, productos y estado.',
  },
  {
    antes: 'Facturas escritas a mano',
    ahora: 'Una factura interna que se emite desde el pedido y guarda su saldo.',
  },
  {
    antes: 'Ir a la bodega para saber cómo va el negocio',
    ahora: 'Reportes de facturación, utilidad y productos, desde donde estés.',
  },
];

export interface PasoRecorrido {
  estado: EstadoPedido;
  descripcion: string;
}

export const PASOS_RECORRIDO: PasoRecorrido[] = [
  {
    estado: 'pendiente',
    descripcion: 'El cliente o tu equipo crea el pedido y las unidades quedan reservadas.',
  },
  {
    estado: 'facturado',
    descripcion: 'Alguien lo revisa y emite la factura interna, de contado o financiada.',
  },
  {
    estado: 'empacado',
    descripcion: 'Quien empaca ve cada producto con el cuarto y la caja donde está.',
  },
  {
    estado: 'en_reparto',
    descripcion: 'El pedido queda asignado a la persona que lo lleva.',
  },
  {
    estado: 'entregado',
    descripcion: 'Se registra la entrega y los pagos descuentan el saldo de la factura.',
  },
];

export interface AreaFunciones {
  titulo: string;
  icono: LucideIcon;
  funciones: string[];
}

export const AREAS_FUNCIONES: AreaFunciones[] = [
  {
    titulo: 'Inventario',
    icono: Tag,
    funciones: [
      'Productos con fotos, variantes y ubicación por cuarto y caja.',
      'Entradas, salidas y ajustes, con historial de cada movimiento.',
      'Alertas cuando un producto baja de su stock mínimo.',
    ],
  },
  {
    titulo: 'Catálogo',
    icono: Store,
    funciones: [
      'Un enlace que se abre sin iniciar sesión.',
      'Búsqueda, categorías y filtro de productos disponibles.',
      'Precios que puedes programar para una fecha.',
    ],
  },
  {
    titulo: 'Pedidos',
    icono: ClipboardList,
    funciones: [
      'Los crea el cliente desde el catálogo o tu equipo a su nombre.',
      'Reserva de unidades al crearlos, para no vender de más.',
      'Estado visible desde que se crean hasta que se entregan.',
    ],
  },
  {
    titulo: 'Ventas y cobros',
    icono: Wallet,
    funciones: [
      'Facturas internas con pagos, saldo y vencimiento.',
      'Pagos en efectivo y transferencias que alguien confirma.',
      'Devoluciones por daño, con fotos y aprobación.',
    ],
  },
];

export interface RolPortada {
  nombre: string;
  descripcion: string;
}

export const ROLES_PORTADA: RolPortada[] = [
  {
    nombre: 'Administrador de la empresa',
    descripcion: 'Consulta reportes, pedidos y facturas, y decide qué puede hacer cada persona.',
  },
  {
    nombre: 'Encargada de la bodega',
    descripcion: 'Mantiene productos y precios, registra mercancía, factura y revisa devoluciones.',
  },
  {
    nombre: 'Empacador',
    descripcion: 'Abre la lista de pedidos por empacar y ubica cada producto.',
  },
  {
    nombre: 'Distribuidor',
    descripcion: 'Crea pedidos para sus clientes, registra entregas y cobra.',
  },
  {
    nombre: 'Cliente',
    descripcion: 'Ve el catálogo, hace pedidos y consulta en qué van.',
  },
];

export interface PasoInicio {
  titulo: string;
  descripcion: string;
}

export const PASOS_INICIO: PasoInicio[] = [
  {
    titulo: 'Almacenity registra tu empresa',
    descripcion: 'Tu bodega queda con su propio espacio, separado del de las demás empresas.',
  },
  {
    titulo: 'El Administrador recibe una invitación',
    descripcion:
      'Llega a su correo. Con ella crea su contraseña y activa la verificación en dos pasos.',
  },
  {
    titulo: 'Tu equipo entra con su propia cuenta',
    descripcion: 'El Administrador invita a cada persona y le asigna un rol.',
  },
];
