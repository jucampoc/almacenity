export function usuarioDeEmpresa(nombreUsuario: string, identificadorEmpresa: string): string {
  return `${nombreUsuario.trim().toLowerCase() || 'usuario'}@${identificadorEmpresa}`;
}
