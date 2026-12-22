import type {
  AvisoVinculo,
  BloqueoAvisos,
  ColaCorreo,
  DetalleCasoReclamo,
  EstadoAvisoSuscripcion,
  EstadoCasoReclamo,
  EstadoComercial,
  EstadoCorreccionVinculo,
  EstadoDominioEmpresa,
  EstadoOperativoEmpresa,
  EstadoRecuperacion,
  EstadoSolicitudSeparacion,
  FiltroSuscripcion,
  ImpedimentoCorreccion,
  ImpedimentoRecuperacion,
  ImpedimentoVinculo,
  LimitesContratados,
  MotivoCasoReclamo,
  MotivoRevisionAviso,
  OperacionCorreccionVinculo,
  PerfilRecuperacion,
  ResultadoCierreAviso,
  SentidoSaldo,
  TipoAvisoSuscripcion,
  TipoCierreSuscripcion,
  UltimoIntentoAviso,
} from '@almacenity/tipos';
import type { VarianteEtiqueta } from '../../componentes/Etiqueta';

export const CLASES_TARJETA =
  'flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';

export function siONo(valor: boolean): string {
  return valor ? 'Sí' : 'No';
}

export const RUTA_PLATAFORMA = '/plataforma';
export const TITULO_PLATAFORMA = 'Plataforma de Almacenity';
export const RUTA_EMPRESAS = '/plataforma/empresas';
export const RUTA_ALMACENAMIENTO = '/plataforma/almacenamiento';
export const RUTA_NUEVA_EMPRESA = '/plataforma/empresas/nueva';
export const RUTA_RECLAMOS = '/plataforma/reclamos';
export const RUTA_RECUPERACIONES = '/plataforma/recuperaciones';
export const RUTA_DOMINIOS = '/plataforma/dominios';
export const RUTA_CORRECCIONES = '/plataforma/correcciones-vinculo';
export const RUTA_SOLICITUDES = '/plataforma/correcciones-vinculo/solicitudes';
export const RUTA_REVINCULAR = '/plataforma/correcciones-vinculo/revincular';
export const RUTA_AVISOS_REVISION = '/plataforma/avisos-en-revision';
export const RUTA_RECHAZOS = '/plataforma/rechazos-telefono';
export const PERMISO_EMPRESAS_VER = 'plataforma.empresas.ver';
export const PERMISO_EMPRESAS_CREAR = 'plataforma.empresas.crear';
export const PERMISO_EMPRESAS_SUBDOMINIO = 'plataforma.empresas.subdominio';
export const PERMISO_EMPRESAS_SUSPENDER = 'plataforma.empresas.suspender';
export const PERMISO_EMPRESAS_SUSCRIPCION = 'plataforma.empresas.suscripcion';
export const PERMISO_VER = 'plataforma.reclamos.ver';
export const PERMISO_REVISAR = 'plataforma.reclamos.revisar';
export const PERMISO_APROBAR = 'plataforma.reclamos.aprobar';
export const PERMISO_RECUPERACIONES_VER = 'plataforma.recuperaciones.ver';
export const PERMISO_RECUPERACIONES_REVISAR = 'plataforma.recuperaciones.revisar';
export const PERMISO_RECUPERACIONES_APROBAR = 'plataforma.recuperaciones.aprobar';
export const PERMISO_DOMINIOS = 'plataforma.dominios.gestionar';
export const PERMISO_REENVIAR = 'plataforma.avisos_vinculo.reenviar';
export const PERMISO_CERRAR = 'plataforma.avisos_vinculo.cerrar';
export const PERMISO_REANUDAR = 'plataforma.cola_correo.reanudar';
export const PERMISO_RECHAZOS = 'plataforma.rechazos_telefono.ver';

export const TEXTO_ESTADO_EMPRESA: Record<EstadoOperativoEmpresa, string> = {
  activa: 'Activa',
  suspendida: 'Suspendida',
};

export const VARIANTE_ESTADO_EMPRESA: Record<EstadoOperativoEmpresa, VarianteEtiqueta> = {
  activa: 'exito',
  suspendida: 'advertencia',
};

export const TEXTO_SUSCRIPCION: Record<FiltroSuscripcion, string> = {
  con_suscripcion: 'Con suscripción',
  sin_suscripcion: 'Sin suscripción',
  no_facturable: 'No facturable',
  al_dia: 'Al día',
  en_gracia: 'En gracia',
  vencida: 'Vencida',
};

export const VARIANTE_ESTADO_COMERCIAL: Record<EstadoComercial, VarianteEtiqueta> = {
  al_dia: 'exito',
  en_gracia: 'advertencia',
  vencida: 'peligro',
};

export const TEXTO_CIERRE_SUSCRIPCION: Record<TipoCierreSuscripcion, string> = {
  reemplazo: 'por reemplazo',
  terminacion: 'por terminación',
};

export const TEXTO_SENTIDO_SALDO: Record<SentidoSaldo, string> = {
  a_favor: 'A favor de la empresa',
  a_cargo: 'A cargo de la empresa',
};

export const TEXTO_AVISO_SUSCRIPCION: Record<TipoAvisoSuscripcion, string> = {
  vencimiento: 'Vencimiento',
  inicio_gracia: 'Inicio de la gracia',
  fin_gracia: 'Fin de la gracia',
  suspension: 'Suspensión',
  pago_confirmado: 'Pago confirmado',
};

export const TEXTO_ESTADO_AVISO_SUSCRIPCION: Record<EstadoAvisoSuscripcion, string> = {
  pendiente: 'pendiente',
  en_curso: 'enviándose',
  enviado: 'enviado',
  no_entregado: 'no se pudo entregar',
  incierto: 'no se sabe si llegó',
  descartado: 'no se envió porque dejó de ser cierto',
};

const FORMATO_MEGABYTES = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

const UNIDADES_TAMANO = [
  { bytes: 1_000_000_000, nombre: 'GB' },
  { bytes: 1_000_000, nombre: 'MB' },
  { bytes: 1_000, nombre: 'kB' },
];

export function formatearTamano(bytes: number): string {
  const unidad = UNIDADES_TAMANO.find(function (opcion) {
    return bytes >= opcion.bytes;
  });
  return unidad
    ? `${FORMATO_MEGABYTES.format(bytes / unidad.bytes)} ${unidad.nombre}`
    : `${bytes} B`;
}

export function formatearFotos(cantidad: number): string {
  return cantidad === 1 ? '1 foto' : `${cantidad} fotos`;
}

export function formatearLimites(limites: LimitesContratados): string {
  return `${limites.limiteUsuarios} usuarios del personal, ${limites.limiteProductosActivos} productos activos y ${FORMATO_MEGABYTES.format(limites.limiteAlmacenamientoBytes / 1_000_000)} MB de fotos (este último todavía no se exige)`;
}

export function admiteRevinculacion(caso: DetalleCasoReclamo): boolean {
  return (
    caso.estado === 'pendiente' &&
    (caso.impedimento === 'perfil_de_otra_cuenta' || caso.impedimento === 'perfil_separado')
  );
}

export const TEXTO_ESTADO: Record<EstadoCasoReclamo, string> = {
  pendiente: 'Pendiente de revisión',
  por_aprobar: 'Espera segunda aprobación',
  vinculado: 'Vinculado',
  no_resuelto: 'Cerrado sin resolver',
};

export const VARIANTE_ESTADO: Record<EstadoCasoReclamo, VarianteEtiqueta> = {
  pendiente: 'advertencia',
  por_aprobar: 'informacion',
  vinculado: 'exito',
  no_resuelto: 'neutra',
};

export const TEXTO_MOTIVO: Record<MotivoCasoReclamo, string> = {
  contacto_no_verificable: 'El contacto no se pudo verificar',
  conflicto: 'El perfil exige revisión: tiene otro vínculo, pedidos o cambios de contacto',
  sin_coincidencia: 'No hay un perfil que coincida',
};

export const TEXTO_IMPEDIMENTO: Record<ImpedimentoVinculo, string> = {
  sin_evidencia:
    'No hay una prueba de control del contacto que constaba en el perfil. El caso sigue pendiente o se cierra sin resolver.',
  empresa_no_disponible: 'La empresa no está activa.',
  cuenta_no_disponible: 'La cuenta que reclama no está activa.',
  cuenta_con_perfil:
    'La cuenta que reclama ya tiene un perfil y solo puede tener uno: conserva el suyo. Este caso solo se puede cerrar sin resolver.',
  perfil_de_otra_cuenta:
    'El perfil es de otra cuenta. Un reclamo no puede separarlo: si ese vínculo está equivocado, hay que revincularlo con una operación aparte.',
  perfil_separado:
    'El perfil se separó de otra cuenta. Solo se puede volver a vincular con una revinculación, aparte de este reclamo.',
  perfil_no_disponible: 'El perfil reclamado no está activo.',
  ya_vinculado: 'El perfil ya es de la cuenta que reclama.',
  contacto_cambiado: 'El contacto del perfil cambió después de la prueba de control.',
  contacto_repetido: 'Varios perfiles de la empresa tienen el mismo contacto.',
  caso_cambiado: 'El caso cambió después de la revisión. Recházalo para que se revise otra vez.',
};

export const TEXTO_ESTADO_CORRECCION: Record<EstadoCorreccionVinculo, string> = {
  por_aprobar: 'Espera segunda aprobación',
  separado: 'Vínculo separado',
  revinculado: 'Perfil revinculado',
  rechazada: 'Rechazada',
  retirada: 'Retirada por la cuenta',
};

export const VARIANTE_ESTADO_CORRECCION: Record<EstadoCorreccionVinculo, VarianteEtiqueta> = {
  por_aprobar: 'informacion',
  separado: 'exito',
  revinculado: 'exito',
  rechazada: 'neutra',
  retirada: 'neutra',
};

export const TEXTO_OPERACION: Record<OperacionCorreccionVinculo, string> = {
  separacion_solicitada: 'Separación pedida por la cuenta vinculada',
  revinculacion: 'Revinculación a otra cuenta',
  separacion_con_prueba: 'Separación anterior, con prueba de otra cuenta',
};

export const TEXTO_ESTADO_SOLICITUD: Record<EstadoSolicitudSeparacion, string> = {
  sin_confirmar: 'Sin confirmar',
  confirmada: 'Pendiente de soporte',
  por_aprobar: 'Espera segunda aprobación',
  separado: 'Vínculo separado',
  retirada: 'Retirada por la cuenta',
  sin_efecto: 'Sin efecto',
};

export const VARIANTE_ESTADO_SOLICITUD: Record<EstadoSolicitudSeparacion, VarianteEtiqueta> = {
  sin_confirmar: 'neutra',
  confirmada: 'advertencia',
  por_aprobar: 'informacion',
  separado: 'exito',
  retirada: 'neutra',
  sin_efecto: 'neutra',
};

export const TEXTO_IMPEDIMENTO_CORRECCION: Record<ImpedimentoCorreccion, string> = {
  empresa_no_disponible: TEXTO_IMPEDIMENTO.empresa_no_disponible,
  cuenta_no_disponible: TEXTO_IMPEDIMENTO.cuenta_no_disponible,
  cuenta_con_perfil: 'La cuenta que reclama ya tiene un perfil y solo puede tener uno.',
  perfil_no_disponible: TEXTO_IMPEDIMENTO.perfil_no_disponible,
  ya_vinculado: TEXTO_IMPEDIMENTO.ya_vinculado,
  contacto_cambiado: TEXTO_IMPEDIMENTO.contacto_cambiado,
  contacto_repetido: TEXTO_IMPEDIMENTO.contacto_repetido,
  caso_cambiado:
    'El caso cambió después de la propuesta. Recházala para que se proponga otra vez si hace falta.',
  sin_confirmar:
    'La cuenta vinculada no ha confirmado la solicitud con su correo de acceso. El vínculo no cambia y la solicitud sigue pendiente.',
  vinculo_cambiado:
    'La cuenta ya no está vinculada a ese perfil o hizo una solicitud más reciente.',
  sin_vinculo_previo:
    'El perfil nunca ha tenido cuenta: no hay nada que revincular. Se resuelve en el reclamo.',
  prueba_usada: 'Esta prueba de control ya se usó en otra corrección.',
  operacion_retirada:
    'Esta separación se propuso con la regla anterior, sin la confirmación de la cuenta vinculada. Solo se puede rechazar.',
};

export const TEXTO_TIPO_AVISO: Record<AvisoVinculo['tipo'], string> = {
  perfil_separado: 'A la cuenta que tenía el perfil',
  perfil_recibido: 'A la cuenta que recibió el perfil',
};

export const TEXTO_ESTADO_AVISO: Record<AvisoVinculo['estado'], string> = {
  pendiente: 'Pendiente',
  enviado: 'Enviado',
  no_entregado: 'No se pudo entregar',
  cerrado: 'Cerrado sin reenvío',
};

export const VARIANTE_ESTADO_AVISO: Record<AvisoVinculo['estado'], VarianteEtiqueta> = {
  pendiente: 'informacion',
  enviado: 'exito',
  no_entregado: 'advertencia',
  cerrado: 'neutra',
};

export const TEXTO_CIERRE_AVISO: Record<ResultadoCierreAviso, string> = {
  entrega_confirmada: 'Cerrado; entrega confirmada por el proveedor',
  entrega_no_confirmada: 'Cerrado sin reenvío; entrega no confirmada',
};

export const TEXTO_AMBITO_CORREO: Record<ColaCorreo['tipo'], string> = {
  cuenta: 'Cuenta del proveedor',
  credencial: 'Credencial del proveedor',
  instancia: 'Instancia del proveedor',
};

export const TEXTO_BLOQUEO_AVISOS: Record<BloqueoAvisos, string> = {
  sin_calendario:
    'El envío de avisos está detenido: falta configurar las esperas entre intentos. Los avisos siguen pendientes y no se pierden.',
  sin_canal:
    'El envío de avisos está detenido: falta configurar el canal de correo. Los avisos siguen pendientes y no se pierden.',
};

export const TEXTO_FALLO_AVISO: Record<NonNullable<AvisoVinculo['fallo']>, string> = {
  sin_correo_verificado: 'La cuenta no tiene un correo de acceso verificado.',
  envio_fallido: 'El envío falló.',
  plazo_proveedor: 'No se envió: el proveedor de correo pidió esperar.',
  resultado_incierto: 'No se sabe si el envío llegó.',
};

export const TEXTO_MOTIVO_REVISION: Record<MotivoRevisionAviso, string> = {
  plazo_proveedor: 'El proveedor pidió esperar más de 24 horas',
  resultado_incierto: 'No se sabe si el correo llegó',
};

export const TEXTO_ESTADO_INTENTO: Record<UltimoIntentoAviso['estado'], string> = {
  en_curso: 'En curso, sin respuesta todavía',
  aceptado: 'Aceptado por el proveedor',
  rechazado: 'Rechazado por el proveedor',
  incierto: 'Sin respuesta confirmada',
};

export const TEXTO_ESTADO_RECUPERACION: Record<EstadoRecuperacion, string> = {
  pendiente: 'Pendiente de revisión',
  por_aprobar: 'Falta la segunda aprobación',
  aprobada: 'Aprobada, sin completar',
  enlace_vencido: 'Enlace vencido',
  completada: 'Completada',
  rechazada: 'Rechazada',
  anulada: 'Anulada por otra solicitud',
};

export const VARIANTE_ESTADO_RECUPERACION: Record<EstadoRecuperacion, VarianteEtiqueta> = {
  pendiente: 'advertencia',
  por_aprobar: 'informacion',
  aprobada: 'informacion',
  enlace_vencido: 'neutra',
  completada: 'exito',
  rechazada: 'neutra',
  anulada: 'neutra',
};

export const TEXTO_ESTADO_DOMINIO: Record<EstadoDominioEmpresa, string> = {
  pendiente: 'Por verificar',
  vencido: 'Vencido sin verificar',
  verificado: 'Verificado',
  retirado: 'Retirado',
};

export const VARIANTE_ESTADO_DOMINIO: Record<EstadoDominioEmpresa, VarianteEtiqueta> = {
  pendiente: 'advertencia',
  vencido: 'neutra',
  verificado: 'exito',
  retirado: 'neutra',
};

export const TEXTO_PERFIL_RECUPERACION: Record<PerfilRecuperacion, string> = {
  empleado: 'Empleado',
  administrador_tienda: 'Administrador de tienda',
  administrador_empresa: 'Administrador de la empresa',
  administrador_unico: 'Administrador único de la empresa',
};

export const TEXTO_IMPEDIMENTO_RECUPERACION: Record<ImpedimentoRecuperacion, string> = {
  empresa_no_disponible: 'La empresa está suspendida, inactiva o sin código: no se puede aprobar.',
  cuenta_no_disponible: 'La cuenta está desactivada o ya no admite esta recuperación.',
  cuenta_cambiada:
    'La cuenta cambió de contraseña, correo, rol o estado después de la solicitud. Hace falta una solicitud nueva.',
  contacto_no_vigente: 'El correo de recuperación ya no está vigente para esta cuenta.',
  sin_prueba_de_contacto: 'No se demostró el control del correo de recuperación.',
  sin_codigo_guardado:
    'La cuenta es administrativa y no se demostró un código de recuperación guardado.',
  sin_dominio_verificado:
    'Es la única persona que administra la empresa y la empresa no tiene un dominio corporativo verificado. Solo se puede rechazar.',
  dominio_no_admitido:
    'Es la única persona que administra la empresa y no se puede comprobar el dominio de su correo de recuperación. Solo se puede rechazar.',
  dominio_corporativo:
    'Es la única persona que administra la empresa y su correo de recuperación es de un dominio de la empresa. Solo se puede rechazar.',
};
