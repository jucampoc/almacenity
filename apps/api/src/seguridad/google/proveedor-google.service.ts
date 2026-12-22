import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as oidc from 'openid-client';
import { OrigenCentralService } from '../sesiones/origen-central.service';
import {
  ALCANCE_GOOGLE,
  EMISOR_GOOGLE,
  leerCredencialesGoogle,
  MENSAJE_GOOGLE_NO_DISPONIBLE,
  nonceDe,
  VARIABLE_GOOGLE_CLIENTE_ID,
  VARIABLE_GOOGLE_CLIENTE_SECRETO,
  VARIABLE_GOOGLE_RETORNO,
  verificadorPkceDe,
  type CredencialesGoogle,
  type SecretosIntento,
} from './reglas-google';

export const FETCH_GOOGLE = Symbol('FETCH_GOOGLE');
const ESPERA_GOOGLE_SEGUNDOS = 10;
const VIGENCIA_DESCUBRIMIENTO_MS = 60 * 60_000;
const LARGO_MAXIMO_SUJETO = 255;

export interface IdentidadGoogle {
  sujeto: string;
  correo: string | null;
  correoVerificado: boolean;
}

function codigoDe(error: unknown): string {
  const codigo = (error as { code?: unknown } | null)?.code;
  return typeof codigo === 'string' && /^[A-Z_]{1,60}$/.test(codigo) ? codigo : 'DESCONOCIDO';
}

@Injectable()
export class ProveedorGoogleService {
  private readonly registro = new Logger(ProveedorGoogleService.name);
  private readonly credenciales: CredencialesGoogle | null;
  private descubierta: { configuracion: oidc.Configuration; hasta: number } | null = null;

  constructor(
    configuracion: ConfigService,
    origenes: OrigenCentralService,
    @Inject(FETCH_GOOGLE)
    private readonly buscar: oidc.CustomFetch,
  ) {
    const valores = {
      clienteId: configuracion.get<string>(VARIABLE_GOOGLE_CLIENTE_ID),
      secreto: configuracion.get<string>(VARIABLE_GOOGLE_CLIENTE_SECRETO),
      retorno: configuracion.get<string>(VARIABLE_GOOGLE_RETORNO),
    };
    this.credenciales = leerCredencialesGoogle(valores, origenes.origen?.origen ?? null);
    const intentada = Object.values(valores).some(function (valor) {
      return (valor ?? '').trim() !== '';
    });
    if (intentada && !this.credenciales) {
      this.registro.warn(
        `Google queda desactivado: revisa ${VARIABLE_GOOGLE_CLIENTE_ID}, ${VARIABLE_GOOGLE_CLIENTE_SECRETO}, ${VARIABLE_GOOGLE_RETORNO} y CENTRAL_ORIGEN.`,
      );
    }
  }

  disponible(): boolean {
    return this.credenciales !== null;
  }

  exigir(): CredencialesGoogle {
    if (!this.credenciales) {
      throw new ServiceUnavailableException(MENSAJE_GOOGLE_NO_DISPONIBLE);
    }
    return this.credenciales;
  }

  private async configuracion(): Promise<oidc.Configuration> {
    const { clienteId, secreto } = this.exigir();
    if (this.descubierta && Date.now() < this.descubierta.hasta) {
      return this.descubierta.configuracion;
    }
    const configuracion = await oidc.discovery(
      new URL(EMISOR_GOOGLE),
      clienteId,
      { id_token_signed_response_alg: 'RS256' },
      oidc.ClientSecretPost(secreto),
      {
        timeout: ESPERA_GOOGLE_SEGUNDOS,
        execute: [oidc.enableNonRepudiationChecks],
        [oidc.customFetch]: this.buscar,
      },
    );
    this.descubierta = { configuracion, hasta: Date.now() + VIGENCIA_DESCUBRIMIENTO_MS };
    return configuracion;
  }

  async urlDeAutorizacion({ estado, navegador }: SecretosIntento): Promise<string> {
    const { retorno } = this.exigir();
    try {
      const configuracion = await this.configuracion();
      return oidc.buildAuthorizationUrl(configuracion, {
        response_type: 'code',
        redirect_uri: retorno,
        scope: ALCANCE_GOOGLE,
        state: estado,
        nonce: nonceDe(navegador),
        code_challenge: await oidc.calculatePKCECodeChallenge(verificadorPkceDe(navegador)),
        code_challenge_method: 'S256',
        prompt: 'select_account',
      }).href;
    } catch (error) {
      this.registro.warn(`No se pudo consultar la configuración de Google (${codigoDe(error)}).`);
      throw new ServiceUnavailableException(MENSAJE_GOOGLE_NO_DISPONIBLE);
    }
  }

  async sujetoDe(
    parametros: URLSearchParams,
    { estado, navegador }: SecretosIntento,
  ): Promise<string | null> {
    return (await this.identidadDe(parametros, { estado, navegador }))?.sujeto ?? null;
  }

  async identidadDe(
    parametros: URLSearchParams,
    { estado, navegador }: SecretosIntento,
  ): Promise<IdentidadGoogle | null> {
    const actual = new URL(this.exigir().retorno);
    actual.search = parametros.toString();
    try {
      const respuesta = await oidc.authorizationCodeGrant(await this.configuracion(), actual, {
        expectedState: estado,
        expectedNonce: nonceDe(navegador),
        pkceCodeVerifier: verificadorPkceDe(navegador),
        idTokenExpected: true,
      });
      const claims = respuesta.claims();
      const sujeto = claims?.sub;
      if (!sujeto || sujeto.length > LARGO_MAXIMO_SUJETO) {
        return null;
      }
      const correo = typeof claims.email === 'string' ? claims.email : null;
      return {
        sujeto,
        correo,
        correoVerificado: claims.email_verified === true,
      };
    } catch (error) {
      this.registro.warn(`Se rechazó una respuesta de Google (${codigoDe(error)}).`);
      return null;
    }
  }
}
