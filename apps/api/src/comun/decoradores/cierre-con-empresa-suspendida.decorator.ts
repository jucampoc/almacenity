import { SetMetadata } from '@nestjs/common';

export const CLAVE_CIERRE_CON_EMPRESA_SUSPENDIDA = 'cierreConEmpresaSuspendida';

export function CierreConEmpresaSuspendida() {
  return SetMetadata(CLAVE_CIERRE_CON_EMPRESA_SUSPENDIDA, true);
}
