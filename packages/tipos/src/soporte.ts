import type { ImpedimentoIndependencia } from './cuentas.js';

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
  | 'perfil_de_otra_cuenta'
  | 'perfil_separado'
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

export type AutorCambioContacto = 'titular' | 'personal' | 'desconocido';

export interface CambioContactoReclamo {
  id: number;
  autor: AutorCambioContacto;
  anterior: string | null;
  nuevo: string | null;
  duranteReclamo: boolean;
  cambiadoEn: string;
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
  perfilConPedidos: boolean;
  impedimento: ImpedimentoVinculo | null;
  revisionPorAprobar: { id: number; propia: boolean } | null;
  revisiones: RevisionCasoReclamo[];
  cambiosContacto: CambioContactoReclamo[];
  avisos: AvisoVinculo[];
  bloqueoAvisos: BloqueoAvisos | null;
}

export const ESTADOS_RECUPERACION = [
  'pendiente',
  'por_aprobar',
  'aprobada',
  'enlace_vencido',
  'completada',
  'rechazada',
  'anulada',
] as const;
export type EstadoRecuperacion = (typeof ESTADOS_RECUPERACION)[number];

export type PerfilRecuperacion =
  'empleado' | 'administrador_tienda' | 'administrador_empresa' | 'administrador_unico';

export type ImpedimentoRecuperacion =
  | 'empresa_no_disponible'
  | 'cuenta_no_disponible'
  | 'cuenta_cambiada'
  | 'contacto_no_vigente'
  | 'sin_prueba_de_contacto'
  | 'sin_codigo_guardado'
  | ImpedimentoIndependencia;

export type DecisionRevisionRecuperacion = 'favorable' | 'rechazada';

export interface RecuperacionResumen {
  id: number;
  empresa: string;
  perfil: PerfilRecuperacion | null;
  estado: EstadoRecuperacion;
  impedimento: ImpedimentoRecuperacion | null;
  demostradaEn: string;
}

export interface PaginaRecuperaciones {
  recuperaciones: RecuperacionResumen[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface DetalleRecuperacion extends RecuperacionResumen {
  solicitadaEn: string;
  correoEnmascarado: string;
  contactoVerificadoEn: string;
  codigoGuardadoEn: string | null;
  completadaEn: string | null;
  enlaceVenceEn: string | null;
  revision: {
    decision: DecisionRevisionRecuperacion;
    motivo: string;
    revisadaPor: string;
    revisadaEn: string;
    propia: boolean;
  } | null;
  aprobacion: {
    decision: DecisionAprobacion;
    motivo: string;
    resueltaPor: string;
    resueltaEn: string;
  } | null;
}

export interface SolicitudRevisionRecuperacion {
  decision: DecisionRevisionRecuperacion;
  motivo: string;
}

export interface SolicitudAprobacionRecuperacion {
  decision: DecisionAprobacion;
  motivo: string;
}

export interface ResultadoDecisionRecuperacion {
  id: number;
  estado: EstadoRecuperacion;
  enlaceEnviado: boolean | null;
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

export const OPERACIONES_CORRECCION_VINCULO = [
  'separacion_solicitada',
  'revinculacion',
  'separacion_con_prueba',
] as const;
export type OperacionCorreccionVinculo = (typeof OPERACIONES_CORRECCION_VINCULO)[number];

export const ESTADOS_CORRECCION_VINCULO = [
  'por_aprobar',
  'separado',
  'revinculado',
  'rechazada',
  'retirada',
] as const;
export type EstadoCorreccionVinculo = (typeof ESTADOS_CORRECCION_VINCULO)[number];

export const ESTADOS_SOLICITUD_SEPARACION = [
  'sin_confirmar',
  'confirmada',
  'por_aprobar',
  'separado',
  'retirada',
  'sin_efecto',
] as const;
export type EstadoSolicitudSeparacion = (typeof ESTADOS_SOLICITUD_SEPARACION)[number];

export type ImpedimentoSeparacion = 'empresa_no_disponible' | 'sin_confirmar' | 'vinculo_cambiado';
export type ImpedimentoCorreccion =
  | Exclude<ImpedimentoVinculo, 'sin_evidencia' | 'perfil_de_otra_cuenta' | 'perfil_separado'>
  | ImpedimentoSeparacion
  | 'sin_vinculo_previo'
  | 'prueba_usada'
  | 'operacion_retirada';

export interface SolicitudSeparacionSoporte {
  id: number;
  empresa: string;
  estado: EstadoSolicitudSeparacion;
  solicitadaEn: string;
  reautenticadaEn: string;
  confirmadaEn: string | null;
  retiradaEn: string | null;
  conFactor: boolean;
  conPedidos: boolean;
  impedimento: ImpedimentoSeparacion | null;
}

export interface PaginaSolicitudesSeparacion {
  solicitudes: SolicitudSeparacionSoporte[];
  total: number;
  pagina: number;
  porPagina: number;
}

export type BloqueoAvisos = 'sin_calendario' | 'sin_canal';

export interface ReenvioAviso {
  generacion: number;
  motivo: string;
  solicitadoPor: string;
  solicitadoEn: string;
  aceptoDuplicado: boolean;
  anterior: { intentos: number; fallo: FalloAviso; resueltoEn: string };
}

export type ResultadoCierreAviso = 'entrega_confirmada' | 'entrega_no_confirmada';

export interface CierreAviso {
  resultado: ResultadoCierreAviso;
  motivo: string;
  cerradoPor: string;
  cerradoEn: string;
  evidencia: 'estado_proveedor' | null;
  evidenciaEn: string | null;
}

export interface SolicitudCierreAviso {
  generacion: number;
  resultado: ResultadoCierreAviso;
  motivo: string;
}

export interface ResultadoCierreRegistrado {
  id: number;
  resultado: ResultadoCierreAviso;
}

export interface ColaCorreo {
  id: string;
  tipo: 'cuenta' | 'credencial' | 'instancia';
  actual: boolean;
  plazoEn: string | null;
  avisos: number;
  reanudables: number;
  ultimaReanudacion: {
    reanudadaPor: string;
    reanudadaEn: string;
    motivo: string;
    avisosAfectados: number;
  } | null;
}

export interface ColasCorreo {
  colas: ColaCorreo[];
  avisosPorMinuto: number;
}

export interface ResultadoReanudacionCola {
  id: string;
  avisosAfectados: number;
}

export interface SolicitudReenvioAviso {
  generacion: number;
  motivo: string;
  aceptaDuplicado?: boolean;
}

export interface ResultadoReenvioAviso {
  id: number;
  generacion: number;
}

export type FalloAviso =
  'sin_correo_verificado' | 'envio_fallido' | 'plazo_proveedor' | 'resultado_incierto';

export const MOTIVOS_REVISION_AVISO = ['plazo_proveedor', 'resultado_incierto'] as const;
export type MotivoRevisionAviso = (typeof MOTIVOS_REVISION_AVISO)[number];

export interface UltimoIntentoAviso {
  generacion: number;
  estado: 'en_curso' | 'aceptado' | 'rechazado' | 'incierto';
  iniciadoEn: string;
  resueltoEn: string | null;
}

export interface AvisoVinculo {
  id: number;
  generacion: number;
  tipo: 'perfil_separado' | 'perfil_recibido';
  estado: 'pendiente' | 'enviado' | 'no_entregado' | 'cerrado';
  intentos: number;
  fallo: FalloAviso | null;
  proximoIntentoEn: string | null;
  resueltoEn: string | null;
  reenvios: ReenvioAviso[];
  destinatarioVerificado: boolean;
  reenvioDisponibleEn: string | null;
  plazoProveedorEn: string | null;
  motivoRevision: MotivoRevisionAviso | null;
  ultimoIntento: UltimoIntentoAviso | null;
  cierre: CierreAviso | null;
  reanudadoEn: string | null;
  entregaConsultable: boolean;
}

export interface AvisoEnRevision {
  id: number;
  empresa: string;
  tipo: AvisoVinculo['tipo'];
  correccionId: number | null;
  reclamoId: number | null;
  generacion: number;
  intentos: number;
  revisionDesde: string;
  motivoRevision: MotivoRevisionAviso;
  plazoProveedorEn: string | null;
  ultimoIntento: UltimoIntentoAviso | null;
  destinatarioVerificado: boolean;
  reenvioDisponibleEn: string | null;
}

export interface PaginaAvisosEnRevision {
  avisos: AvisoEnRevision[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface CorreccionVinculo {
  id: number;
  operacion: OperacionCorreccionVinculo;
  reclamoId: number | null;
  solicitudId: number | null;
  empresa: string;
  estado: EstadoCorreccionVinculo;
  motivo: string;
  evidencia: Omit<EvidenciaCasoReclamo, 'id'> | null;
  confirmacion: { solicitadaEn: string; reautenticadaEn: string; confirmadaEn: string } | null;
  requiereSegundaAprobacion: boolean;
  propuestaPor: string;
  propuestaEn: string;
  propia: boolean;
  impedimento: ImpedimentoCorreccion | null;
  aprobacion: RevisionCasoReclamo['aprobacion'];
}

export interface DetalleCorreccionVinculo extends CorreccionVinculo {
  avisos: AvisoVinculo[];
  bloqueoAvisos: BloqueoAvisos | null;
}

export interface PaginaCorreccionesVinculo {
  correcciones: CorreccionVinculo[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface SolicitudSepararVinculo {
  solicitudId: number;
  motivo: string;
}

export interface SolicitudRevincularPerfil {
  reclamoId: number;
  evidenciaId: number;
  motivo: string;
}

export interface SolicitudAprobacionCorreccion {
  decision: DecisionAprobacion;
  motivo: string;
}

export interface ResultadoCorreccionVinculo {
  id: number;
  estado: EstadoCorreccionVinculo;
}

export const LONGITUD_DOMINIO_EMPRESA = 228;

export type EstadoDominioEmpresa = 'pendiente' | 'vencido' | 'verificado' | 'retirado';

export interface EmpresaConDominios {
  id: number;
  nombre: string;
  verificados: number;
}

export interface PaginaEmpresasDominios {
  empresas: EmpresaConDominios[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface DominioEmpresa {
  id: number;
  dominio: string;
  estado: EstadoDominioEmpresa;
  registroDns: { nombre: string; valor: string } | null;
  iniciadoPor: string;
  iniciadoEn: string;
  venceEn: string;
  verificadoPor: string | null;
  verificadoEn: string | null;
  retiradoPor: string | null;
  retiradoEn: string | null;
  motivoRetiro: string | null;
}

export interface DominiosDeEmpresa {
  id: number;
  nombre: string;
  consultaDisponible: boolean;
  dominios: DominioEmpresa[];
}

export interface SolicitudDominioEmpresa {
  dominio: string;
}

export interface ResultadoDominioEmpresa {
  id: number;
  estado: EstadoDominioEmpresa;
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

export interface EventoAuditoriaSoporte {
  dia: string;
  accion: 'reenvio_aviso' | 'cierre_aviso' | 'reanudacion_cola';
  resultado: 'aceptado' | 'rechazado' | 'suprimido';
  codigo: string | null;
  tope: 'repetido' | 'maximo' | null;
  total: number;
}

export interface DeteccionAcceso {
  dia: string;
  tipo:
    'bloqueo_cuenta' | 'bloqueos_repetidos' | 'identificadores_por_origen' | 'origenes_por_empresa';
  operacion: string;
  total: number;
}

export interface MetricasAuditoriaSoporte {
  dias: number;
  eventos: EventoAuditoriaSoporte[];
  detecciones: DeteccionAcceso[];
}
