export const PATRON_CODIGO_EMPRESA = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const NOMBRES_RESERVADOS = ['www', 'api', 'admin', 'app', 'mail', 'status'];

export function esCodigoEmpresaValido(valor: string): boolean {
  return PATRON_CODIGO_EMPRESA.test(valor) && !NOMBRES_RESERVADOS.includes(valor);
}
