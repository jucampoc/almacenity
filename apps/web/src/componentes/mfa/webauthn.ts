import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';

export const MENSAJE_PASSKEY_CANCELADA =
  'No se completó la llave de acceso. Inténtalo de nuevo o usa otro método.';

export function passkeysDisponibles(): boolean {
  return browserSupportsWebAuthn();
}

export function crearPasskey(opciones: PublicKeyCredentialCreationOptionsJSON) {
  return startRegistration({ optionsJSON: opciones });
}

export function usarPasskey(opciones: PublicKeyCredentialRequestOptionsJSON) {
  return startAuthentication({ optionsJSON: opciones });
}
