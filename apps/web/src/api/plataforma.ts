import type { RespuestaVerificacionCorreo } from '@almacenity/tipos';
import { solicitar } from './cliente';

export function verificarCorreoOperador(token: string): Promise<RespuestaVerificacionCorreo> {
  return solicitar<RespuestaVerificacionCorreo>('/plataforma/verificacion-correo', {
    metodo: 'POST',
    cuerpo: { token },
  });
}
