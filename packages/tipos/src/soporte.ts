export const CODIGO_REAUTENTICACION_PENDIENTE = 'REAUTENTICACION_PENDIENTE';
export const LONGITUD_MOTIVO_SOPORTE = { minima: 10, maxima: 500 } as const;
export const CASOS_POR_PAGINA_SOPORTE = 20;

export const ESTADOS_CASO_RECLAMO = [
  'pendiente',
  'por_aprobar',
  'vinculado',
  'no_resuelto',
] as const;
export type EstadoCasoReclamo = (typeof ESTADOS_CASO_RECLAMO)[number];

export type ViaReclamo = 'telefono' | 'correo';
export type MotivoCasoReclamo = 'contacto_no_verificable' | 'conflicto' | 'sin_coincidencia';
export type DecisionRevision = 'vincular' | 'no_resuelto';
export type DecisionAprobacion = 'aprobada' | 'rechazada';

export type ImpedimentoVinculo =
  | 'sin_evidencia'
  | 'empresa_no_disponible'
  | 'cuenta_no_disponible'
  | 'cuenta_con_perfil'
  | 'perfil_no_disponible'
  | 'ya_vinculado'
  | 'contacto_cambiado'
  | 'contacto_repetido'
  | 'caso_cambiado';

export interface CasoReclamoResumen {
  id: number;
  empresa: string;
  via: ViaReclamo;
  motivo: MotivoCasoReclamo;
  estado: EstadoCasoReclamo;
  conEvidencia: boolean;
  creadoEn: string;
}

export interface PaginaCasosReclamo {
  casos: CasoReclamoResumen[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface EvidenciaCasoReclamo {
  id: number;
  tipo: 'codigo_correo_contacto';
  demostradaEn: string;
}

export interface RevisionCasoReclamo {
  id: number;
  decision: DecisionRevision;
  motivo: string;
  evidencia: Omit<EvidenciaCasoReclamo, 'id'> | null;
  requiereSegundaAprobacion: boolean;
  revisadaPor: string;
  revisadaEn: string;
  aprobacion: {
    decision: DecisionAprobacion;
    motivo: string;
    resueltaPor: string;
    resueltaEn: string;
  } | null;
}

export interface DetalleCasoReclamo {
  id: number;
  empresa: string;
  via: ViaReclamo;
  motivo: MotivoCasoReclamo;
  estado: EstadoCasoReclamo;
  creadoEn: string;
  correoEnmascarado: string | null;
  evidencia: EvidenciaCasoReclamo | null;
  contactoVigente: boolean;
  perfilDeOtraCuenta: boolean;
  cuentaConPerfil: boolean;
  historialesDistintos: boolean;
  impedimento: ImpedimentoVinculo | null;
  revisionPorAprobar: { id: number; propia: boolean } | null;
  revisiones: RevisionCasoReclamo[];
}

export interface SolicitudRevisionReclamo {
  decision: DecisionRevision;
  motivo: string;
  evidenciaId: number | null;
}

export interface SolicitudAprobacionReclamo {
  revisionId: number;
  decision: DecisionAprobacion;
  motivo: string;
}

export interface ResultadoCasoReclamo {
  id: number;
  estado: EstadoCasoReclamo;
}

export interface RechazoTelefonoRegistrado {
  id: number;
  huella: string | null;
  versionClave: number | null;
  operacion: string;
  creadoEn: string;
}

export interface PaginaRechazosTelefono {
  rechazos: RechazoTelefonoRegistrado[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface EstadoSesionOperador {
  operador: { id: number; nombre: string; correo: string };
  mfaCompletado: boolean;
  venceEn: string;
  permisos: string[];
}

export interface EstadoMfaOperador {
  mfaCompletado: boolean;
  totp: 'confirmado' | 'pendiente' | 'sin_registrar';
  codigosRecuperacionDisponibles: number;
  passkeys: number;
}
