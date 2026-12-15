import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export type TipoDesafioWebauthn = 'registro' | 'autenticacion';

export type ResultadoRegistroPasskey = 'rotada' | 'agregada' | null;

export interface PasskeyGuardada {
  credencialId: string;
  clavePublica: Uint8Array;
  contador: number;
  transportes: string[];
}

export interface PasskeyNueva {
  credencialId: string;
  clavePublica: Uint8Array;
  contador: number;
  transportes: string[];
}

interface FilaPasskey {
  credencial_id: string;
  clave_publica: Uint8Array;
  contador: bigint | number;
  transportes: string[];
}

@Injectable()
export class WebauthnPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  async crearDesafio(
    hashSesion: string,
    tipo: TipoDesafioWebauthn,
    hashDesafio: string,
  ): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ creado: boolean }[]>`
        SELECT public.crear_desafio_webauthn_operador(${hashSesion}, ${tipo}, ${hashDesafio}) AS "creado"`;
    });
    return filas[0]?.creado === true;
  }

  async crearDesafioReautenticacion(hashSesion: string, hashDesafio: string): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ creado: boolean }[]>`
        SELECT public.crear_desafio_reautenticacion_operador(${hashSesion}, ${hashDesafio}) AS "creado"`;
    });
    return filas[0]?.creado === true;
  }

  async reautenticar(
    hashSesion: string,
    hashDesafio: string,
    credencialId: string,
    contador: number,
  ): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ reautenticada: boolean }[]>`
        SELECT public.reautenticar_passkey_operador(
          ${hashSesion}, ${hashDesafio}, ${credencialId}, ${contador}::bigint) AS "reautenticada"`;
    });
    return filas[0]?.reautenticada === true;
  }

  async passkeys(hashSesion: string): Promise<PasskeyGuardada[]> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaPasskey[]>`
        SELECT "credencial_id", "clave_publica", "contador", "transportes"
        FROM public.passkeys_operador_sesion(${hashSesion})`;
    });
    return filas.map(function (fila) {
      return {
        credencialId: fila.credencial_id,
        clavePublica: new Uint8Array(fila.clave_publica),
        contador: Number(fila.contador),
        transportes: fila.transportes,
      };
    });
  }

  async registrar(
    hashSesion: string,
    hashNuevo: string,
    hashDesafio: string,
    passkey: PasskeyNueva,
    hashesCodigos: string[],
  ): Promise<ResultadoRegistroPasskey> {
    const clave = Buffer.from(passkey.clavePublica);
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoRegistroPasskey }[]>`
        SELECT public.registrar_passkey_operador(
          ${hashSesion}, ${hashNuevo}, ${hashDesafio}, ${passkey.credencialId}, ${clave}::bytea,
          ${passkey.contador}::bigint, ${passkey.transportes}::text[], ${hashesCodigos}::text[]) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async verificar(
    hashSesion: string,
    hashNuevo: string,
    hashDesafio: string,
    credencialId: string,
    contador: number,
  ): Promise<boolean> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ verificado: boolean }[]>`
        SELECT public.verificar_passkey_operador(
          ${hashSesion}, ${hashNuevo}, ${hashDesafio}, ${credencialId}, ${contador}::bigint) AS "verificado"`;
    });
    return filas[0]?.verificado === true;
  }
}
