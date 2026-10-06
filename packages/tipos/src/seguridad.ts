export const ROLES = ['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'] as const;

export type Rol = (typeof ROLES)[number];
