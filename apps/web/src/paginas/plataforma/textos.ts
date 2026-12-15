import type { EstadoCasoReclamo, ImpedimentoVinculo, MotivoCasoReclamo } from '@almacenity/tipos';
import type { VarianteEtiqueta } from '../../componentes/Etiqueta';

export const RUTA_PLATAFORMA = '/plataforma';
export const RUTA_RECLAMOS = '/plataforma/reclamos';
export const RUTA_RECHAZOS = '/plataforma/rechazos-telefono';
export const PERMISO_VER = 'plataforma.reclamos.ver';
export const PERMISO_REVISAR = 'plataforma.reclamos.revisar';
export const PERMISO_APROBAR = 'plataforma.reclamos.aprobar';
export const PERMISO_RECHAZOS = 'plataforma.rechazos_telefono.ver';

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
  conflicto: 'El perfil o la cuenta ya tienen otro vínculo',
  sin_coincidencia: 'No hay un perfil que coincida',
};

export const TEXTO_IMPEDIMENTO: Record<ImpedimentoVinculo, string> = {
  sin_evidencia:
    'No hay una prueba de control del contacto que constaba en el perfil. El caso sigue pendiente o se cierra sin resolver.',
  empresa_no_disponible: 'La empresa no está activa.',
  cuenta_no_disponible: 'La cuenta que reclama no está activa.',
  cuenta_con_perfil:
    'La cuenta que reclama ya tiene un perfil. Falta una decisión sobre qué hacer con él, así que no se puede vincular.',
  perfil_no_disponible: 'El perfil reclamado no está activo.',
  ya_vinculado: 'El perfil ya es de la cuenta que reclama.',
  contacto_cambiado: 'El contacto del perfil cambió después del reclamo.',
  contacto_repetido: 'Varios perfiles de la empresa tienen el mismo contacto.',
  caso_cambiado: 'El caso cambió después de la revisión. Recházalo para que se revise otra vez.',
};
