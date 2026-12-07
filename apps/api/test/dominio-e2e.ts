export const DOMINIO_E2E = 'almacenity.prueba';

export function hostDeEmpresa(identificador: string): string {
  return `${identificador}.${DOMINIO_E2E}`;
}

export const HOST_PLATAFORMA_E2E = `admin.${DOMINIO_E2E}`;
export const ORIGEN_PLATAFORMA_E2E = `https://${HOST_PLATAFORMA_E2E}`;
export const HOST_CENTRAL_E2E = `app.${DOMINIO_E2E}`;
export const ORIGEN_CENTRAL_E2E = `https://${HOST_CENTRAL_E2E}`;
export const TEXTOS_LEGALES_E2E = {
  terminos: 'terminos-de-prueba-e2e',
  avisoTratamiento: 'aviso-de-prueba-e2e',
};

const SUBDOMINIOS_DE_PRUEBA = new Map<number, string>([[1, 'principal']]);

export function registrarSubdominioDePrueba(empresaId: number, subdominio: string): void {
  SUBDOMINIOS_DE_PRUEBA.set(empresaId, subdominio);
}

export function hostDeToken(token: string): string {
  const carga = JSON.parse(
    Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
  ) as {
    empresaId?: number;
  };
  return hostDeEmpresa(SUBDOMINIOS_DE_PRUEBA.get(Number(carga.empresaId)) ?? 'principal');
}
