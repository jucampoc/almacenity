export const DOMINIO_E2E = 'almacenity.prueba';

export function hostDeEmpresa(identificador: string): string {
  return `${identificador}.${DOMINIO_E2E}`;
}

export const HOST_CENTRAL_E2E = `app.${DOMINIO_E2E}`;
export const ORIGEN_CENTRAL_E2E = `https://${HOST_CENTRAL_E2E}`;
export const HOST_PLATAFORMA_E2E = HOST_CENTRAL_E2E;
export const ORIGEN_PLATAFORMA_E2E = ORIGEN_CENTRAL_E2E;
export const TEXTOS_LEGALES_E2E = {
  terminos: 'terminos-de-prueba-e2e',
  avisoTratamiento: 'aviso-de-prueba-e2e',
};
