export const ESTADOS_OPERATIVOS_EMPRESA = ['activa', 'suspendida'] as const;

export type EstadoOperativoEmpresa = (typeof ESTADOS_OPERATIVOS_EMPRESA)[number];

export const LONGITUD_NOMBRE_EMPRESA = 80;
export const LONGITUD_MOTIVO_ESTADO_EMPRESA = 500;

export interface EmpresaPlataforma {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  codigoEmpresa: string | null;
  interna: boolean;
  activa: boolean;
  estadoOperativo: EstadoOperativoEmpresa;
  versionEstado: number;
  creadoEn: string;
}

export interface FiltroEmpresasPlataforma {
  nombre?: string;
  estado?: EstadoOperativoEmpresa;
}

export interface SolicitudCrearEmpresa {
  nombre: string;
  identificador: string;
  subdominio?: string;
}

export interface EmpresaCreadaPlataforma {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  codigoEmpresa: string | null;
}

export interface SolicitudEstadoEmpresa {
  motivo: string;
  versionEsperada: number;
  claveIdempotencia: string;
}

export interface ResultadoEstadoEmpresa {
  id: number;
  estadoOperativo: EstadoOperativoEmpresa;
  versionEstado: number;
  repetido: boolean;
}

export interface ResultadoSubdominioEmpresa {
  id: number;
  subdominio: string;
  cambiado: boolean;
}

export interface ResultadoCodigoEmpresa {
  id: number;
  codigoEmpresa: string;
  asignado: boolean;
}

export interface SolicitudInvitacionAdministrador {
  nombre: string;
  correo: string;
}
