export const DOMINIO_E2E = 'almacenity.prueba';

export function hostDeEmpresa(identificador: string): string {
  return `${identificador}.${DOMINIO_E2E}`;
}

export const HOST_PLATAFORMA_E2E = `admin.${DOMINIO_E2E}`;
export const ORIGEN_PLATAFORMA_E2E = `https://${HOST_PLATAFORMA_E2E}`;
