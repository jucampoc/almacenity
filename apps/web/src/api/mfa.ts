import {
  CABECERA_INGRESO_MFA,
  type AceptacionesAcceso,
  type EstadoIngresoMfa,
  type EstadoMfaCuenta,
  type Reautenticacion,
  type RegistroTotpCuenta,
  type RespuestaAccesoMfa,
} from '@almacenity/tipos';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { solicitar } from './cliente';

export type OpcionesRegistroPasskey = PublicKeyCredentialCreationOptionsJSON & {
  codigoReemplazo?: string;
};

const RUTA_INGRESO = '/seguridad/mfa/ingreso';
const RUTA_MFA = '/seguridad/mfa';

export const clavesMfa = {
  estado: ['seguridad', 'mfa'] as const,
};

function enIngreso<T>(token: string, ruta: string, cuerpo?: unknown): Promise<T> {
  return solicitar<T>(`${RUTA_INGRESO}${ruta}`, {
    metodo: ruta === '' ? 'GET' : 'POST',
    cuerpo,
    cabeceras: { [CABECERA_INGRESO_MFA]: token },
    sinSesion: true,
  });
}

export function estadoIngreso(token: string): Promise<EstadoIngresoMfa> {
  return enIngreso<EstadoIngresoMfa>(token, '');
}

export function nuevoTotpIngreso(token: string): Promise<RegistroTotpCuenta> {
  return enIngreso<RegistroTotpCuenta>(token, '/totp');
}

export function confirmarTotpIngreso(
  token: string,
  codigo: string,
  aceptaciones?: AceptacionesAcceso,
): Promise<RespuestaAccesoMfa> {
  return enIngreso<RespuestaAccesoMfa>(token, '/totp/confirmar', { codigo, aceptaciones });
}

export function opcionesRegistroIngreso(
  token: string,
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return enIngreso<PublicKeyCredentialCreationOptionsJSON>(token, '/passkeys/opciones-registro');
}

export function registrarPasskeyIngreso(
  token: string,
  respuesta: unknown,
  aceptaciones?: AceptacionesAcceso,
): Promise<RespuestaAccesoMfa> {
  return enIngreso<RespuestaAccesoMfa>(token, '/passkeys/registro', { respuesta, aceptaciones });
}

export function verificarTotpIngreso(
  token: string,
  codigo: string,
  aceptaciones?: AceptacionesAcceso,
): Promise<RespuestaAccesoMfa> {
  return enIngreso<RespuestaAccesoMfa>(token, '/totp/verificar', { codigo, aceptaciones });
}

export function opcionesPasskeyIngreso(
  token: string,
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return enIngreso<PublicKeyCredentialRequestOptionsJSON>(token, '/passkeys/opciones');
}

export function verificarPasskeyIngreso(
  token: string,
  respuesta: unknown,
  aceptaciones?: AceptacionesAcceso,
): Promise<RespuestaAccesoMfa> {
  return enIngreso<RespuestaAccesoMfa>(token, '/passkeys/verificar', { respuesta, aceptaciones });
}

export function usarCodigoIngreso(
  token: string,
  codigo: string,
  aceptaciones?: AceptacionesAcceso,
): Promise<RespuestaAccesoMfa> {
  return enIngreso<RespuestaAccesoMfa>(token, '/recuperacion', { codigo, aceptaciones });
}

export function obtenerEstadoMfa(): Promise<EstadoMfaCuenta> {
  return solicitar<EstadoMfaCuenta>(RUTA_MFA);
}

export function opcionesReautenticacion(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return solicitar<PublicKeyCredentialRequestOptionsJSON>(`${RUTA_MFA}/reautenticacion/opciones`, {
    metodo: 'POST',
  });
}

export function nuevoTotp(reautenticacion: Reautenticacion): Promise<RegistroTotpCuenta> {
  return solicitar<RegistroTotpCuenta>(`${RUTA_MFA}/totp`, {
    metodo: 'POST',
    cuerpo: { reautenticacion },
  });
}

export function confirmarTotp(codigo: string): Promise<RespuestaAccesoMfa> {
  return solicitar<RespuestaAccesoMfa>(`${RUTA_MFA}/totp/confirmar`, {
    metodo: 'POST',
    cuerpo: { codigo },
  });
}

export function eliminarTotp(reautenticacion: Reautenticacion): Promise<RespuestaAccesoMfa> {
  return solicitar<RespuestaAccesoMfa>(`${RUTA_MFA}/totp/eliminar`, {
    metodo: 'POST',
    cuerpo: { reautenticacion },
  });
}

export function opcionesRegistroPasskey(
  reautenticacion: Reautenticacion,
): Promise<OpcionesRegistroPasskey> {
  return solicitar<OpcionesRegistroPasskey>(`${RUTA_MFA}/passkeys/opciones-registro`, {
    metodo: 'POST',
    cuerpo: { reautenticacion },
  });
}

export function registrarPasskey(respuesta: unknown): Promise<RespuestaAccesoMfa> {
  return solicitar<RespuestaAccesoMfa>(`${RUTA_MFA}/passkeys/registro`, {
    metodo: 'POST',
    cuerpo: { respuesta },
  });
}

export function eliminarPasskey(
  id: number,
  reautenticacion: Reautenticacion,
): Promise<RespuestaAccesoMfa> {
  return solicitar<RespuestaAccesoMfa>(`${RUTA_MFA}/passkeys/${id}/eliminar`, {
    metodo: 'POST',
    cuerpo: { reautenticacion },
  });
}

export function regenerarCodigos(reautenticacion: Reautenticacion): Promise<RespuestaAccesoMfa> {
  return solicitar<RespuestaAccesoMfa>(`${RUTA_MFA}/codigos-recuperacion`, {
    metodo: 'POST',
    cuerpo: { reautenticacion },
  });
}
