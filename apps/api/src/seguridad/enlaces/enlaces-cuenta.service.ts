import { Injectable } from '@nestjs/common';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { esDestinatarioValido } from '../../comun/correo/correo-transaccional';
import {
  calcularHashToken,
  esFormatoDeToken,
  generarTokenVerificacion,
} from '../../plataforma/verificacion-correo/token-verificacion';
import type { Transaccion } from '../seguridad.repository';
import { EnlacesCuentaRepository, type EnlaceBloqueado } from './enlaces-cuenta.repository';
import {
  normalizarCorreoCuenta,
  PROPOSITO_MIGRACION,
  PROPOSITOS_ACTIVACION,
} from './vigencias-enlaces';

export interface SolicitudEnlace {
  empresaId: number;
  usuarioId: number;
  proposito: PropositoEnlaceCuenta;
  correoNuevo?: string;
}

export interface EnlaceEmitido {
  token: string;
  correo: string;
  venceEn: Date;
}

export interface SolicitudConsumo {
  empresaId: number;
  proposito: PropositoEnlaceCuenta | readonly PropositoEnlaceCuenta[];
  token: string;
}

export interface EnlaceConsumido {
  usuarioId: number;
  proposito: PropositoEnlaceCuenta;
  correo: string;
}

export type MotivoSinEmision =
  | 'cuenta_inexistente'
  | 'sin_correo'
  | 'correo_sin_verificar'
  | 'correo_verificado'
  | 'correo_invalido'
  | 'correo_sin_cambio'
  | 'correo_en_uso'
  | 'cuenta_activada'
  | 'cuenta_no_activa';

export class EnlaceNoEmitido extends Error {
  constructor(readonly motivo: MotivoSinEmision) {
    super(`No se emitió el enlace: ${motivo}.`);
    this.name = 'EnlaceNoEmitido';
  }
}

@Injectable()
export class EnlacesCuentaService {
  constructor(private readonly repositorio: EnlacesCuentaRepository) {}

  emitir(solicitud: SolicitudEnlace, tx?: Transaccion): Promise<EnlaceEmitido> {
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(tx, async function (transaccion) {
      const cuenta = await repositorio.bloquearCuenta(
        transaccion,
        solicitud.empresaId,
        solicitud.usuarioId,
      );
      if (!cuenta) {
        throw new EnlaceNoEmitido('cuenta_inexistente');
      }
      const activacion = PROPOSITOS_ACTIVACION.includes(solicitud.proposito);
      if (activacion && cuenta.activadaEn) {
        throw new EnlaceNoEmitido('cuenta_activada');
      }
      if (!activacion && (!cuenta.activadaEn || !cuenta.activo)) {
        throw new EnlaceNoEmitido('cuenta_no_activa');
      }
      const actual = cuenta.correo ? normalizarCorreoCuenta(cuenta.correo) : null;
      let correo: string;
      if (solicitud.proposito === 'cambio_correo') {
        correo = normalizarCorreoCuenta(solicitud.correoNuevo ?? '');
        if (!esDestinatarioValido(correo)) {
          throw new EnlaceNoEmitido('correo_invalido');
        }
        if (correo === actual) {
          throw new EnlaceNoEmitido('correo_sin_cambio');
        }
        if (await repositorio.correoEnUso(transaccion, solicitud.empresaId, correo, cuenta.id)) {
          throw new EnlaceNoEmitido('correo_en_uso');
        }
      } else {
        if (!actual) {
          throw new EnlaceNoEmitido('sin_correo');
        }
        if (!esDestinatarioValido(actual)) {
          throw new EnlaceNoEmitido('correo_invalido');
        }
        if (solicitud.proposito === 'restablecimiento_contrasena' && !cuenta.correoVerificadoEn) {
          throw new EnlaceNoEmitido('correo_sin_verificar');
        }
        if (solicitud.proposito === PROPOSITO_MIGRACION && cuenta.correoVerificadoEn) {
          throw new EnlaceNoEmitido('correo_verificado');
        }
        correo = actual;
      }
      await repositorio.invalidarPendientes(
        transaccion,
        solicitud.empresaId,
        cuenta.id,
        solicitud.proposito,
      );
      const token = generarTokenVerificacion();
      const { venceEn } = await repositorio.insertar(transaccion, {
        empresaId: solicitud.empresaId,
        usuarioId: cuenta.id,
        proposito: solicitud.proposito,
        correo,
        tokenHash: calcularHashToken(token),
      });
      return { token, correo, venceEn };
    });
  }

  destinatario(
    empresaId: number,
    proposito: PropositoEnlaceCuenta,
    token: string,
  ): Promise<string | null> {
    return esFormatoDeToken(token)
      ? this.repositorio.correoDeEnlace(empresaId, proposito, calcularHashToken(token))
      : Promise.resolve(null);
  }

  consumir(solicitud: SolicitudConsumo, tx?: Transaccion): Promise<EnlaceConsumido | null> {
    if (typeof solicitud.token !== 'string' || !esFormatoDeToken(solicitud.token)) {
      return Promise.resolve(null);
    }
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(tx, async function (transaccion) {
      const enlace = await repositorio.bloquearPorHash(
        transaccion,
        solicitud.empresaId,
        calcularHashToken(solicitud.token),
      );
      if (
        !enlace ||
        !propositosDe(solicitud).includes(enlace.proposito) ||
        enlace.usadoEn ||
        enlace.invalidadoEn
      ) {
        return null;
      }
      if (enlace.vencido || !(await aplicar(repositorio, transaccion, solicitud, enlace))) {
        await repositorio.marcarInvalidado(transaccion, enlace.id);
        return null;
      }
      await repositorio.marcarUsado(transaccion, enlace.id);
      return { usuarioId: enlace.usuarioId, proposito: enlace.proposito, correo: enlace.correo };
    });
  }
}

function propositosDe(solicitud: SolicitudConsumo): readonly PropositoEnlaceCuenta[] {
  return typeof solicitud.proposito === 'string' ? [solicitud.proposito] : solicitud.proposito;
}

async function aplicar(
  repositorio: EnlacesCuentaRepository,
  tx: Transaccion,
  solicitud: SolicitudConsumo,
  enlace: EnlaceBloqueado,
): Promise<boolean> {
  const cuenta = await repositorio.bloquearCuenta(tx, solicitud.empresaId, enlace.usuarioId);
  if (!cuenta) {
    return false;
  }
  const activacion = PROPOSITOS_ACTIVACION.includes(enlace.proposito);
  if (activacion ? cuenta.activadaEn !== null : !cuenta.activadaEn || !cuenta.activo) {
    return false;
  }
  const actual = cuenta.correo ? normalizarCorreoCuenta(cuenta.correo) : null;
  if (enlace.proposito === 'cambio_correo') {
    if (await repositorio.correoEnUso(tx, solicitud.empresaId, enlace.correo, cuenta.id)) {
      return false;
    }
    await repositorio.cambiarCorreoVerificado(tx, solicitud.empresaId, cuenta.id, enlace.correo);
    return true;
  }
  if (enlace.proposito === 'recuperacion_cuenta') {
    return cuenta.correoVerificadoEn !== null;
  }
  if (actual !== enlace.correo) {
    return false;
  }
  if (enlace.proposito === PROPOSITO_MIGRACION && cuenta.correoVerificadoEn) {
    return false;
  }
  if (activacion || enlace.proposito === PROPOSITO_MIGRACION) {
    await repositorio.verificarCorreo(tx, solicitud.empresaId, cuenta.id);
    return true;
  }
  return cuenta.correoVerificadoEn !== null;
}
