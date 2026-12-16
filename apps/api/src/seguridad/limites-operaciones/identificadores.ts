import type { Request } from 'express';
import type { TipoIdentificadorLimite } from '../../comun/decoradores/limite-operacion.decorator';
import { normalizarTelefono } from '../../comun/limites/limites';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { normalizarCorreoOperador } from '../../plataforma/autenticacion/contrasena-operador';
import type { SesionPlataformaActual } from '../../plataforma/autenticacion/solicitud-plataforma';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { normalizarCodigoEmpresa } from '../entrada/entrada-central.service';

export interface SolicitudConIdentificador extends Omit<Request, 'body'> {
  body?: Record<string, unknown>;
  usuario?: UsuarioAutenticado;
  sesionPlataforma?: SesionPlataformaActual;
}

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor : null;
}

export function identificadorDe(
  tipo: TipoIdentificadorLimite,
  solicitud: SolicitudConIdentificador,
): string | null {
  const { usuario, sesionPlataforma, body } = solicitud;
  if (tipo === 'cuenta') {
    return usuario ? JSON.stringify(['cuenta', usuario.empresaId, usuario.sub]) : null;
  }
  if (tipo === 'operador') {
    return sesionPlataforma ? JSON.stringify(['operador', sesionPlataforma.operadorId]) : null;
  }
  if (tipo === 'telefono') {
    const telefono = normalizarTelefono(body?.telefono);
    return telefono ? JSON.stringify(['telefono', telefono]) : null;
  }
  const correo = texto(body?.correo);
  if (!correo) {
    return null;
  }
  if (tipo === 'correo_operador') {
    return JSON.stringify(['correo_operador', normalizarCorreoOperador(correo)]);
  }
  const codigo = texto(body?.codigoEmpresa);
  return codigo
    ? JSON.stringify([
        'correo_empresa',
        normalizarCodigoEmpresa(codigo),
        normalizarCorreoCuenta(correo),
      ])
    : null;
}
