import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  AceptacionesAcceso,
  EstadoIngresoMfa,
  IngresoMfaPendiente,
  RegistroTotpCuenta,
  RespuestaAccesoMfa,
} from '@almacenity/tipos';
import { AceptacionesAccesoService } from '../cuentas/aceptaciones-acceso.service';
import { excepcionEmpresaSuspendida } from '../../comun/suspension/empresa-suspendida';
import { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import { MENSAJE_ORIGEN_NO_PERMITIDO } from '../sesiones/mensajes-sesiones';
import type { Transaccion } from '../seguridad.repository';
import type { ContrasenaVerificada } from '../sesiones/sesiones-cuenta.repository';
import {
  AccesoCuentaService,
  type AccesoEmitido,
  type ContextoAcceso,
} from './acceso-cuenta.service';
import { ContextoMfaService, type PeticionMfa } from './contexto-mfa.service';
import {
  FactoresMfaService,
  type CambioConCodigos,
  type ContextoWebauthn,
} from './factores-mfa.service';
import {
  MENSAJE_CODIGO_MFA_INVALIDO,
  MENSAJE_INGRESO_MFA_INVALIDO,
  MENSAJE_PASSKEY_INVALIDA,
  MENSAJE_PASSKEY_NO_DISPONIBLE,
  MENSAJE_SIN_FACTOR,
  MENSAJE_SIN_TOTP_PENDIENTE,
  MENSAJE_YA_TIENE_FACTOR,
} from './mensajes-mfa';
import {
  MfaCuentaRepository,
  type ConIngreso,
  type DatosCuentaMfa,
  type IngresoVigente,
  type MetodoIngreso,
  type ResultadoCambio,
} from './mfa-cuenta.repository';
import { generarTokenIngreso, hashSha256, intentoMfa, leerTokenIngreso } from './reglas-mfa';

const METODOS_SEGUROS = new Set(['GET', 'HEAD']);

export interface DatosNuevoIngreso {
  empresaId: number;
  usuarioId: number;
  metodo: MetodoIngreso;
  verificacion?: ContrasenaVerificada;
}

export interface AccesoMfaRealizado {
  respuesta: RespuestaAccesoMfa;
  cookie: string | null;
}

interface CambioConAcceso extends CambioConCodigos {
  emitido: AccesoEmitido;
}

interface IngresoResuelto {
  ingreso: IngresoVigente;
  cuenta: ConIngreso;
  datos: DatosCuentaMfa;
  acceso: ContextoAcceso;
  webauthn: ContextoWebauthn | null;
}

function ingresoInvalido(): UnauthorizedException {
  return new UnauthorizedException(MENSAJE_INGRESO_MFA_INVALIDO);
}

export function etiquetaCuenta(datos: DatosCuentaMfa, empresaId: number): string {
  return `${datos.correo ?? datos.telefono ?? datos.nombre} (${datos.codigoEmpresa ?? `empresa ${empresaId}`})`;
}

@Injectable()
export class IngresosMfaService {
  constructor(
    private readonly repositorio: MfaCuentaRepository,
    private readonly factores: FactoresMfaService,
    private readonly accesos: AccesoCuentaService,
    private readonly limites: LimitesCuentasService,
    private readonly contexto: ContextoMfaService,
    private readonly aceptaciones: AceptacionesAccesoService,
  ) {}

  async crear(datos: DatosNuevoIngreso, tx?: Transaccion): Promise<IngresoMfaPendiente | null> {
    const token = generarTokenIngreso(datos.empresaId);
    const creado = await this.repositorio.crearIngreso(
      {
        empresaId: datos.empresaId,
        usuarioId: datos.usuarioId,
        metodo: datos.metodo,
        identificadorHash: hashSha256(token),
        verificacion: datos.verificacion,
      },
      tx,
    );
    if (creado.resultado !== 'creado') {
      return null;
    }
    return {
      token,
      venceEn: creado.venceEn.toISOString(),
      requiere: creado.tieneFactor ? 'verificacion' : 'enrolamiento',
    };
  }

  private async resolver(
    peticion: PeticionMfa,
    recibidas?: AceptacionesAcceso,
  ): Promise<IngresoResuelto> {
    const leido = leerTokenIngreso(peticion.token);
    if (!leido) {
      throw ingresoInvalido();
    }
    const ingreso = await this.repositorio.buscarIngreso(leido.empresaId, leido.hash);
    if (!ingreso) {
      throw ingresoInvalido();
    }
    const cuenta: ConIngreso = {
      empresaId: ingreso.empresaId,
      usuarioId: ingreso.usuarioId,
      ingresoId: ingreso.id,
    };
    const datos = await this.repositorio.datosCuenta(cuenta);
    if (!datos) {
      throw ingresoInvalido();
    }
    if (ingreso.metodo === 'central') {
      const origen = this.contexto.origenCentral;
      if (
        !origen ||
        !this.contexto.esHostCentral(peticion.hostname) ||
        !datos.codigoEmpresa ||
        !(datos.empresaOperativa || datos.admiteSoloLectura || datos.impedidaPorSuspension)
      ) {
        throw ingresoInvalido();
      }
      if (
        !METODOS_SEGUROS.has(peticion.metodoHttp) &&
        !this.contexto.esOrigenCentral(peticion.origen)
      ) {
        throw new ForbiddenException(MENSAJE_ORIGEN_NO_PERMITIDO);
      }
      if (datos.impedidaPorSuspension) {
        throw excepcionEmpresaSuspendida();
      }
      return {
        ingreso,
        cuenta: {
          ...cuenta,
          aceptaciones: { textos: this.aceptaciones.exigirTextos(), recibidas },
        },
        datos,
        acceso: {
          metodo: 'central',
          empresaId: ingreso.empresaId,
          usuarioId: ingreso.usuarioId,
          codigoEmpresa: datos.codigoEmpresa,
          seguro: origen.seguro,
          cookies: peticion.cookies,
          agente: peticion.agente,
        },
        webauthn: this.contexto.webauthnCentral(),
      };
    }
    if (!(await this.contexto.esHostDeEmpresa(peticion.hostname, ingreso.empresaId))) {
      throw ingresoInvalido();
    }
    return {
      ingreso,
      cuenta,
      datos,
      acceso: { metodo: 'heredado', empresaId: ingreso.empresaId, usuarioId: ingreso.usuarioId },
      webauthn: this.contexto.webauthnHeredado(peticion.hostname, peticion.origen),
    };
  }

  private exigirEnrolamiento(resuelto: IngresoResuelto): void {
    if (resuelto.ingreso.tieneFactor) {
      throw new ConflictException(MENSAJE_YA_TIENE_FACTOR);
    }
  }

  private exigirVerificacion(resuelto: IngresoResuelto): void {
    if (!resuelto.ingreso.tieneFactor) {
      throw new ConflictException(MENSAJE_SIN_FACTOR);
    }
  }

  private exigirWebauthn(resuelto: IngresoResuelto): ContextoWebauthn {
    if (!resuelto.webauthn) {
      throw new BadRequestException(MENSAJE_PASSKEY_NO_DISPONIBLE);
    }
    return resuelto.webauthn;
  }

  private async limitado(
    resuelto: IngresoResuelto,
    peticion: PeticionMfa,
    mensaje: string,
    operacion: () => Promise<ResultadoCambio | CambioConCodigos | CambioConAcceso | null>,
  ): Promise<AccesoMfaRealizado> {
    if (resuelto.cuenta.aceptaciones) {
      await this.aceptaciones.exigir(resuelto.cuenta, resuelto.cuenta.aceptaciones.recibidas);
    }
    const intento = intentoMfa(
      'verificacion_mfa',
      peticion.ip,
      resuelto.cuenta.empresaId,
      resuelto.cuenta.usuarioId,
    );
    await this.limites.exigir(intento);
    const resultado = await operacion();
    if (!resultado) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(mensaje);
    }
    await this.limites.registrarExito(intento);
    const { acceso, datos } = resuelto;
    if (acceso.metodo === 'central' && datos.correo) {
      await this.limites.registrarExito({
        operacion: 'inicio_sesion',
        ip: peticion.ip,
        empresa: acceso.codigoEmpresa,
        correo: datos.correo,
      });
    }
    const emitido =
      'emitido' in resultado
        ? resultado.emitido
        : await this.accesos.emitir(resuelto.acceso, resultado.version, true);
    return {
      respuesta: {
        acceso: emitido.acceso,
        codigosRecuperacion: 'codigos' in resultado ? resultado.codigos : null,
      },
      cookie: emitido.cookie,
    };
  }

  async estado(peticion: PeticionMfa): Promise<EstadoIngresoMfa> {
    const resuelto = await this.resolver(peticion);
    const estado = await this.factores.estado(resuelto.cuenta);
    return {
      requiere: resuelto.ingreso.tieneFactor ? 'verificacion' : 'enrolamiento',
      passkeys: resuelto.webauthn ? estado.passkeys.length : 0,
      totp: estado.totp,
      codigosRecuperacion: estado.codigosDisponibles,
      aceptaciones: resuelto.cuenta.aceptaciones
        ? await this.aceptaciones.pendientes(resuelto.cuenta)
        : [],
    };
  }

  async nuevoTotp(peticion: PeticionMfa): Promise<RegistroTotpCuenta> {
    const resuelto = await this.resolver(peticion);
    this.exigirEnrolamiento(resuelto);
    const registro = await this.factores.nuevoTotp(
      resuelto.cuenta,
      etiquetaCuenta(resuelto.datos, resuelto.cuenta.empresaId),
    );
    if (!registro) {
      throw new ConflictException(MENSAJE_YA_TIENE_FACTOR);
    }
    return registro;
  }

  async confirmarTotp(
    peticion: PeticionMfa,
    codigo: string,
    aceptaciones?: AceptacionesAcceso,
  ): Promise<AccesoMfaRealizado> {
    const resuelto = await this.resolver(peticion, aceptaciones);
    this.exigirEnrolamiento(resuelto);
    if (!(await this.repositorio.totp(resuelto.cuenta, false))) {
      throw new ConflictException(MENSAJE_SIN_TOTP_PENDIENTE);
    }
    const factores = this.factores;
    return this.limitado(resuelto, peticion, MENSAJE_CODIGO_MFA_INVALIDO, function () {
      return factores.confirmarTotp(resuelto.cuenta, codigo, true);
    });
  }

  async opcionesRegistro(peticion: PeticionMfa) {
    const resuelto = await this.resolver(peticion);
    this.exigirEnrolamiento(resuelto);
    const webauthn = this.exigirWebauthn(resuelto);
    const opciones = await this.factores.opcionesRegistro(
      resuelto.cuenta,
      webauthn,
      etiquetaCuenta(resuelto.datos, resuelto.cuenta.empresaId),
      resuelto.datos.nombre,
    );
    if (!opciones) {
      throw ingresoInvalido();
    }
    return opciones;
  }

  async registrarPasskey(
    peticion: PeticionMfa,
    respuesta: Record<string, unknown>,
    aceptaciones?: AceptacionesAcceso,
  ): Promise<AccesoMfaRealizado> {
    const resuelto = await this.resolver(peticion, aceptaciones);
    this.exigirEnrolamiento(resuelto);
    const webauthn = this.exigirWebauthn(resuelto);
    const factores = this.factores;
    return this.limitado(resuelto, peticion, MENSAJE_PASSKEY_INVALIDA, function () {
      return factores.registrarPasskey(resuelto.cuenta, webauthn, respuesta, true);
    });
  }

  async verificarTotp(
    peticion: PeticionMfa,
    codigo: string,
    aceptaciones?: AceptacionesAcceso,
  ): Promise<AccesoMfaRealizado> {
    const resuelto = await this.resolver(peticion, aceptaciones);
    this.exigirVerificacion(resuelto);
    const factores = this.factores;
    return this.limitado(resuelto, peticion, MENSAJE_CODIGO_MFA_INVALIDO, function () {
      return factores.verificarTotp(resuelto.cuenta, codigo);
    });
  }

  async opcionesAutenticacion(peticion: PeticionMfa) {
    const resuelto = await this.resolver(peticion);
    this.exigirVerificacion(resuelto);
    const webauthn = this.exigirWebauthn(resuelto);
    const opciones = await this.factores.opcionesAutenticacion(resuelto.cuenta, webauthn);
    if (!opciones) {
      throw new BadRequestException(MENSAJE_PASSKEY_NO_DISPONIBLE);
    }
    return opciones;
  }

  async verificarPasskey(
    peticion: PeticionMfa,
    respuesta: Record<string, unknown>,
    aceptaciones?: AceptacionesAcceso,
  ): Promise<AccesoMfaRealizado> {
    const resuelto = await this.resolver(peticion, aceptaciones);
    this.exigirVerificacion(resuelto);
    const webauthn = this.exigirWebauthn(resuelto);
    const factores = this.factores;
    return this.limitado(resuelto, peticion, MENSAJE_PASSKEY_INVALIDA, function () {
      return factores.verificarPasskey(resuelto.cuenta, webauthn, respuesta);
    });
  }

  async usarCodigo(
    peticion: PeticionMfa,
    codigo: string,
    aceptaciones?: AceptacionesAcceso,
  ): Promise<AccesoMfaRealizado> {
    const resuelto = await this.resolver(peticion, aceptaciones);
    this.exigirVerificacion(resuelto);
    const factores = this.factores;
    const accesos = this.accesos;
    return this.limitado(resuelto, peticion, MENSAJE_CODIGO_MFA_INVALIDO, async function () {
      const reconocido = await factores.reconocerCodigo(resuelto.cuenta, codigo);
      if (!reconocido) {
        return null;
      }
      const canje = await factores.canjearCodigo(
        resuelto.cuenta,
        reconocido,
        async function (tx, version) {
          return { version, emitido: await accesos.emitir(resuelto.acceso, version, true, tx) };
        },
      );
      return canje ? { ...canje.resultado, codigos: [reconocido.reemplazo] } : null;
    });
  }
}
