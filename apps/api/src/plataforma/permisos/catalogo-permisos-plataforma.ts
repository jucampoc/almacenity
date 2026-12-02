export const PERMISOS_PLATAFORMA = [
  'plataforma.empresas.ver',
  'plataforma.empresas.crear',
  'plataforma.empresas.subdominio',
  'plataforma.empresas.suspender',
] as const;

export type PermisoPlataforma = (typeof PERMISOS_PLATAFORMA)[number];

export function esPermisoPlataforma(valor: string): valor is PermisoPlataforma {
  return (PERMISOS_PLATAFORMA as readonly string[]).includes(valor);
}
