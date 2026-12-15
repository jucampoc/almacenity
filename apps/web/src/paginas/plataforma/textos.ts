import type {
  EstadoCasoReclamo,
  EstadoCorreccionVinculo,
  ImpedimentoSeparacion,
  ImpedimentoVinculo,
  MotivoCasoReclamo,
} from '@almacenity/tipos';
import type { VarianteEtiqueta } from '../../componentes/Etiqueta';

export const CLASES_TARJETA =
  'flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';

export function siONo(valor: boolean): string {
  return valor ? 'Sí' : 'No';
}

export const RUTA_PLATAFORMA = '/plataforma';
export const RUTA_RECLAMOS = '/plataforma/reclamos';
export const RUTA_CORRECCIONES = '/plataforma/correcciones-vinculo';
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
    'La cuenta que reclama ya tiene un perfil y solo puede tener uno: conserva el suyo. Este caso solo se puede cerrar sin resolver.',
  perfil_de_otra_cuenta:
    'El perfil es de otra cuenta. Un reclamo no puede separarlo: si ese vínculo está equivocado, primero hay que corregirlo con una operación aparte.',
  perfil_no_disponible: 'El perfil reclamado no está activo.',
  ya_vinculado: 'El perfil ya es de la cuenta que reclama.',
  contacto_cambiado: 'El contacto del perfil cambió después del reclamo.',
  contacto_repetido: 'Varios perfiles de la empresa tienen el mismo contacto.',
  caso_cambiado: 'El caso cambió después de la revisión. Recházalo para que se revise otra vez.',
};

export const TEXTO_ESTADO_CORRECCION: Record<EstadoCorreccionVinculo, string> = {
  por_aprobar: 'Espera segunda aprobación',
  separado: 'Vínculo separado',
  rechazada: 'Rechazada',
};

export const VARIANTE_ESTADO_CORRECCION: Record<EstadoCorreccionVinculo, VarianteEtiqueta> = {
  por_aprobar: 'informacion',
  separado: 'exito',
  rechazada: 'neutra',
};

export const TEXTO_IMPEDIMENTO_SEPARACION: Record<ImpedimentoSeparacion, string> = {
  empresa_no_disponible: 'La empresa no está activa.',
  sin_otra_cuenta: 'El perfil ya no es de otra cuenta, así que no hay un vínculo por separar.',
  contacto_cambiado: 'El contacto del perfil cambió después de la prueba de control.',
  contacto_repetido: 'Varios perfiles de la empresa tienen el mismo contacto.',
  prueba_usada: 'Esta prueba de control ya se usó para separar un vínculo.',
  caso_cambiado:
    'El caso cambió después de la propuesta. Recházala para que se proponga otra vez si hace falta.',
};
