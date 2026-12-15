import { ErrorApi } from '../../api/cliente';
import { MENSAJE_PASSKEY_CANCELADA } from '../../componentes/mfa/webauthn';

export function errorDeFactor(motivo: unknown): unknown {
  return motivo instanceof ErrorApi ? motivo : new ErrorApi(0, [MENSAJE_PASSKEY_CANCELADA]);
}
