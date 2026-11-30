export const DOMINIO_E2E = 'almacenity.prueba';

export function hostDeEmpresa(identificador: string): string {
  return `${identificador}.${DOMINIO_E2E}`;
}
