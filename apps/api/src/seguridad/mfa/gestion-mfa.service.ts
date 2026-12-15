import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { EstadoMfaCuenta, Reautenticacion, RegistroTotpCuenta } from '@almacenity/tipos';
import { requiereMfa } from '@almacenity/tipos';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import type { SesionDeCuenta, UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import { AccesoCuentaService, type ContextoAcceso } from './acceso-cuenta.service';
import { ContextoMfaService, type PeticionMfa } from './contexto-mfa.service';
import { FactoresMfaService, type ContextoWebauthn } from './factores-mfa.service';
import { etiquetaCuenta, type AccesoMfaRealizado } from './ingresos-mfa.service';
import {
  MENSAJE_CODIGO_MFA_INVALIDO,
  MENSAJE_FACTOR_INEXISTENTE,
  MENSAJE_MFA_NO_APLICA,
  MENSAJE_PASSKEY_INVALIDA,
  MENSAJE_PASSKEY_NO_DISPONIBLE,
  MENSAJE_REAUTENTICACION_INVALIDA,
  MENSAJE_SIN_TOTP_PENDIENTE,
  MENSAJE_ULTIMO_FACTOR,
} from './mensajes-mfa';
import {
  MfaCuentaRepository,
  type Cuenta,
  type EstadoFactores,
  type ResultadoEliminacion,
} from './mfa-cuenta.repository';
import { intentoMfa } from './reglas-mfa';

export interface SesionMfaActual {
  usuario: UsuarioAutenticado;
  sesionCuenta: SesionDeCuenta | undefined;
  peticion: PeticionMfa;
}

interface Gestion {
  cuenta: Cuenta;
  acceso: ContextoAcceso;
  webauthn: ContextoWebauthn | null;
  peticion: PeticionMfa;
}

function aEstadoMfa(estado: EstadoFactores, requerido: boolean): EstadoMfaCuenta {
  return {
    requerido,
    passkeys: estado.passkeys.map(function (passkey) {
      return {
        id: passkey.id,
        creadaEn: passkey.creadaEn.toISOString(),
        ultimoUsoEn: passkey.ultimoUsoEn ? passkey.ultimoUsoEn.toISOString() : null,
      };
    }),
    totp: estado.totp,
    codigosRecuperacionDisponibles: estado.codigosDisponibles,
  };
}

@Injectable()
export class GestionMfaService {
  constructor(
    private readonly repositorio: MfaCuentaRepository,
    private readonly factores: FactoresMfaService,
    private readonly accesos: AccesoCuentaService,
    private readonly limites: LimitesCuentasService,
    private readonly contexto: ContextoMfaService,
  ) {}

  private gestion(actual: SesionMfaActual): Gestion {
    if (!requiereMfa(actual.usuario.clase, actual.usuario.permisos)) {
      throw new ForbiddenException(MENSAJE_MFA_NO_APLICA);
    }
    return this.propia(actual);
  }

  private propia(actual: SesionMfaActual): Gestion {
    const { usuario, sesionCuenta, peticion } = actual;
    const cuenta = { empresaId: usuario.empresaId, usuarioId: usuario.sub };
    if (sesionCuenta) {
      return {
        cuenta,
        peticion,
        acceso: {
          metodo: 'central',
          empresaId: sesionCuenta.empresaId,
          usuarioId: sesionCuenta.usuarioId,
          codigoEmpresa: sesionCuenta.codigoEmpresa,
          seguro: sesionCuenta.seguro,
          cookies: peticion.cookies,
          agente: peticion.agente,
        },
        webauthn: this.contexto.webauthnCentral(),
      };
    }
    return {
      cuenta,
      peticion,
      acceso: { metodo: 'heredado', empresaId: cuenta.empresaId, usuarioId: cuenta.usuarioId },
      webauthn: this.contexto.webauthnHeredado(peticion.hostname, peticion.origen),
    };
  }

  private exigirWebauthn(gestion: Gestion): ContextoWebauthn {
    if (!gestion.webauthn) {
      throw new BadRequestException(MENSAJE_PASSKEY_NO_DISPONIBLE);
    }
    return gestion.webauthn;
  }

  private async reautenticar(gestion: Gestion, reautenticacion: Reautenticacion): Promise<void> {
    const intento = intentoMfa(
      'reautenticacion',
      gestion.peticion.ip,
      gestion.cuenta.empresaId,
      gestion.cuenta.usuarioId,
    );
    await this.limites.exigir(intento);
    let resultado;
    if (reautenticacion.tipo === 'totp') {
      resultado = await this.factores.verificarTotp(gestion.cuenta, reautenticacion.codigo);
    } else if (reautenticacion.tipo === 'recuperacion') {
      resultado = await this.factores.usarCodigo(gestion.cuenta, reautenticacion.codigo);
    } else {
      resultado = await this.factores.verificarPasskey(
        gestion.cuenta,
        this.exigirWebauthn(gestion),
        reautenticacion.respuesta,
      );
    }
    if (!resultado) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_REAUTENTICACION_INVALIDA);
    }
    await this.limites.registrarExito(intento);
  }

  async verificarReautenticacion(
    actual: SesionMfaActual,
    reautenticacion: Reautenticacion,
  ): Promise<void> {
    await this.reautenticar(this.propia(actual), reautenticacion);
  }

  async factoresVigentes(actual: SesionMfaActual): Promise<EstadoMfaCuenta | null> {
    const { usuario } = actual;
    const estado = await this.factores.estado({
      empresaId: usuario.empresaId,
      usuarioId: usuario.sub,
    });
    if (!estado.totp && estado.passkeys.length === 0) {
      return null;
    }
    return aEstadoMfa(estado, requiereMfa(usuario.clase, usuario.permisos));
  }

  private async renovar(
    gestion: Gestion,
    version: number,
    codigos: string[] | null,
  ): Promise<AccesoMfaRealizado> {
    const emitido = await this.accesos.emitir(gestion.acceso, version, true);
    return {
      respuesta: { acceso: emitido.acceso, codigosRecuperacion: codigos },
      cookie: emitido.cookie,
    };
  }

  async estado(actual: SesionMfaActual): Promise<EstadoMfaCuenta> {
    const gestion = this.gestion(actual);
    return aEstadoMfa(await this.factores.estado(gestion.cuenta), true);
  }

  async opcionesReautenticacion(actual: SesionMfaActual) {
    const gestion = (await this.factoresVigentes(actual))
      ? this.propia(actual)
      : this.gestion(actual);
    const opciones = await this.factores.opcionesAutenticacion(
      gestion.cuenta,
      this.exigirWebauthn(gestion),
    );
    if (!opciones) {
      throw new BadRequestException(MENSAJE_PASSKEY_NO_DISPONIBLE);
    }
    return opciones;
  }

  async nuevoTotp(
    actual: SesionMfaActual,
    reautenticacion: Reautenticacion,
  ): Promise<RegistroTotpCuenta> {
    const gestion = this.gestion(actual);
    await this.reautenticar(gestion, reautenticacion);
    const datos = await this.repositorio.datosCuenta(gestion.cuenta);
    const registro = datos
      ? await this.factores.nuevoTotp(
          gestion.cuenta,
          etiquetaCuenta(datos, gestion.cuenta.empresaId),
        )
      : null;
    if (!registro) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return registro;
  }

  async confirmarTotp(actual: SesionMfaActual, codigo: string): Promise<AccesoMfaRealizado> {
    const gestion = this.gestion(actual);
    if (!(await this.repositorio.totp(gestion.cuenta, false))) {
      throw new ConflictException(MENSAJE_SIN_TOTP_PENDIENTE);
    }
    const intento = intentoMfa(
      'reautenticacion',
      gestion.peticion.ip,
      gestion.cuenta.empresaId,
      gestion.cuenta.usuarioId,
    );
    await this.limites.exigir(intento);
    const resultado = await this.factores.confirmarTotp(gestion.cuenta, codigo, false);
    if (!resultado) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_CODIGO_MFA_INVALIDO);
    }
    await this.limites.registrarExito(intento);
    return this.renovar(gestion, resultado.version, null);
  }

  async opcionesRegistro(actual: SesionMfaActual, reautenticacion: Reautenticacion) {
    const gestion = this.gestion(actual);
    const webauthn = this.exigirWebauthn(gestion);
    await this.reautenticar(gestion, reautenticacion);
    const datos = await this.repositorio.datosCuenta(gestion.cuenta);
    const opciones = datos
      ? await this.factores.opcionesRegistro(
          gestion.cuenta,
          webauthn,
          etiquetaCuenta(datos, gestion.cuenta.empresaId),
          datos.nombre,
        )
      : null;
    if (!opciones) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return opciones;
  }

  async registrarPasskey(
    actual: SesionMfaActual,
    respuesta: Record<string, unknown>,
  ): Promise<AccesoMfaRealizado> {
    const gestion = this.gestion(actual);
    const webauthn = this.exigirWebauthn(gestion);
    const resultado = await this.factores.registrarPasskey(
      gestion.cuenta,
      webauthn,
      respuesta,
      false,
    );
    if (!resultado) {
      throw new BadRequestException(MENSAJE_PASSKEY_INVALIDA);
    }
    return this.renovar(gestion, resultado.version, null);
  }

  private async eliminado(
    gestion: Gestion,
    resultado: ResultadoEliminacion,
  ): Promise<AccesoMfaRealizado> {
    if (resultado === 'ultimo') {
      throw new ConflictException(MENSAJE_ULTIMO_FACTOR);
    }
    if (!resultado) {
      throw new NotFoundException(MENSAJE_FACTOR_INEXISTENTE);
    }
    return this.renovar(gestion, resultado.version, null);
  }

  async eliminarPasskey(
    actual: SesionMfaActual,
    passkeyId: number,
    reautenticacion: Reautenticacion,
  ): Promise<AccesoMfaRealizado> {
    const gestion = this.gestion(actual);
    await this.reautenticar(gestion, reautenticacion);
    return this.eliminado(
      gestion,
      await this.repositorio.eliminarPasskey(gestion.cuenta, passkeyId),
    );
  }

  async eliminarTotp(
    actual: SesionMfaActual,
    reautenticacion: Reautenticacion,
  ): Promise<AccesoMfaRealizado> {
    const gestion = this.gestion(actual);
    await this.reautenticar(gestion, reautenticacion);
    return this.eliminado(gestion, await this.repositorio.eliminarTotp(gestion.cuenta));
  }

  async regenerarCodigos(
    actual: SesionMfaActual,
    reautenticacion: Reautenticacion,
  ): Promise<AccesoMfaRealizado> {
    const gestion = this.gestion(actual);
    await this.reautenticar(gestion, reautenticacion);
    const resultado = await this.factores.regenerarCodigos(gestion.cuenta);
    if (!resultado) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return this.renovar(gestion, resultado.version, resultado.codigos);
  }
}
