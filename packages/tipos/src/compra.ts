import type { AceptacionesActivacion, TextoLegal } from './cuentas.js';
import type { EstadoPedido } from './ventas.js';

export const RUTA_COMPRA_CENTRAL = '/comprar';
export const RUTA_RESULTADO_TIENDA = '/catalogo/resultado';

export interface LineaTraspasoCompra {
  varianteId: number;
  cantidad: number;
}

export interface SolicitudTraspasoCompra {
  lineas: LineaTraspasoCompra[];
}

export interface TraspasoCompraEmitido {
  url: string;
  venceEn: string;
}

export interface SolicitudConsumirTraspaso {
  codigoEmpresa: string;
  token: string;
}

export interface TraspasoCompraConsumido {
  codigoEmpresa: string;
  lineas: LineaTraspasoCompra[];
}

export interface TextoPromociones {
  canal: CanalPromociones;
  version: string;
  url: string;
}

export interface CondicionesRegistroCliente {
  textos: TextoLegal[];
  promociones: TextoPromociones | null;
}

export interface SolicitudRegistroCuentaCliente {
  codigoEmpresa: string;
  nombre: string;
  correo: string;
  contrasena: string;
}

export interface SolicitudVerificarRegistroCliente {
  codigoEmpresa: string;
  correo: string;
  contrasena: string;
  codigo: string;
  aceptaciones: AceptacionesActivacion;
  promociones?: string;
}

export interface PerfilCompra {
  nombre: string;
  telefono: string | null;
  direccion: string;
  activo: boolean;
}

export interface EstadoPerfilCompra {
  perfil: PerfilCompra | null;
}

export interface SolicitudPerfilCompra {
  nombre: string;
  direccion: string;
  telefono?: string;
}

export interface SolicitudReclamoPerfil {
  telefono: string;
  confirmo: boolean;
}

export interface CodigoResultadoEmitido {
  url: string | null;
  venceEn: string | null;
}

export interface SolicitudResultadoCompra {
  codigo: string;
}

export interface ResultadoCompraTienda {
  numero: number;
  estado: EstadoPedido;
  total: number;
  lineas: number;
}

export type CanalPromociones = 'correo';

export interface EstadoPromociones {
  texto: TextoPromociones | null;
  autorizada: boolean;
  version: string | null;
  otorgadaEn: string | null;
}

export interface SolicitudAutorizarPromociones {
  version: string;
}
