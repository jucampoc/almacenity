export const PERMISOS_PLATAFORMA = [
  'plataforma.empresas.ver',
  'plataforma.empresas.crear',
  'plataforma.empresas.subdominio',
  'plataforma.empresas.suspender',
  'plataforma.empresas.suscripcion',
  'plataforma.reclamos.ver',
  'plataforma.reclamos.revisar',
  'plataforma.reclamos.aprobar',
  'plataforma.recuperaciones.ver',
  'plataforma.recuperaciones.revisar',
  'plataforma.recuperaciones.aprobar',
  'plataforma.avisos_vinculo.reenviar',
  'plataforma.avisos_vinculo.cerrar',
  'plataforma.cola_correo.reanudar',
  'plataforma.rechazos_telefono.ver',
  'plataforma.dominios.gestionar',
  'plataforma.desarrollador',
] as const;

export const PERMISO_DESARROLLADOR_PLATAFORMA = 'plataforma.desarrollador';

export type PermisoPlataforma = (typeof PERMISOS_PLATAFORMA)[number];

export function esPermisoPlataforma(valor: string): valor is PermisoPlataforma {
  return (PERMISOS_PLATAFORMA as readonly string[]).includes(valor);
}

export function combinaDominios(permisos: readonly string[]): boolean {
  return permisos.includes('plataforma.dominios.gestionar') && permisos.length > 1;
}

export function mezclaSoporteYEmpresas(permisos: readonly string[]): boolean {
  function tieneAlguno(prefijo: string): boolean {
    return permisos.some(function (permiso) {
      return permiso.startsWith(prefijo);
    });
  }
  return (
    (tieneAlguno('plataforma.reclamos.') ||
      tieneAlguno('plataforma.recuperaciones.') ||
      tieneAlguno('plataforma.avisos_vinculo.') ||
      tieneAlguno('plataforma.cola_correo.')) &&
    tieneAlguno('plataforma.empresas.')
  );
}
