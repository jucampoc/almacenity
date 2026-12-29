import type { AceptacionesActivacion, TextoLegal } from './cuentas.js';
import type { EstadoMfaCuenta, Reautenticacion } from './mfa.js';
import type { EstadoPedido } from './ventas.js';

export const RUTA_COMPRA_CENTRAL = '/comprar';
export const RUTA_CONFIRMAR_REGISTRO = '/confirmar-registro';
export const RUTA_RESULTADO_TIENDA = '/catalogo/resultado';

export interface LineaTraspasoCompra {
  varianteId: number;
  cantidad: number;
}

export interface SolicitudTraspasoCompra {
  lineas: LineaTraspasoCompra[];
  codigoMayorista?: string;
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
  codigoMayorista: string | null;
}

export interface TextoPromociones {
  canal: CanalPromociones;
  version: string;
  url: string;
}

export interface CondicionesRegistroCliente {
  textos: TextoLegal[];
}

export interface SolicitudRegistroCuentaCliente {
  codigoEmpresa: string;
  correo: string;
}

export interface SolicitudVerificarRegistroCliente {
  codigoEmpresa: string;
  token: string;
  nombre: string;
  contrasena: string;
  aceptaciones: AceptacionesActivacion;
}

export interface PerfilCompra {
  nombre: string;
  telefono: string | null;
  direccion: string;
  correoContacto: string | null;
  correoContactoVerificado: boolean;
  activo: boolean;
}

export interface EstadoPerfilCompra {
  perfil: PerfilCompra | null;
  promociones: TextoPromociones | null;
}

export interface SolicitudPerfilCompra {
  nombre: string;
  direccion: string;
  telefono?: string;
  correoContacto?: string | null;
  promociones?: string;
}

export interface SolicitudReclamoPerfil {
  telefono: string;
  confirmo: boolean;
}

export interface SolicitudReclamoPorCorreo {
  correo: string;
  confirmo: boolean;
}

export interface SolicitudConfirmarReclamo {
  correo: string;
  codigo: string;
}

export interface ResultadoReclamoPerfil {
  vinculado: boolean;
  mensaje: string;
}

export interface EstadoSeparacionPerfil {
  conPerfil: boolean;
  estado: 'sin_confirmar' | 'en_revision' | null;
  solicitadaEn: string | null;
  confirmadaEn: string | null;
  factores: EstadoMfaCuenta | null;
}

export interface SolicitudRetirarSeparacion {
  contrasena: string;
  reautenticacion?: Reautenticacion;
}

export interface SolicitudSeparacionPerfil extends SolicitudRetirarSeparacion {
  confirmo: boolean;
}

export interface SolicitudConfirmarSeparacion {
  codigo: string;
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
  mayorista: boolean;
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
