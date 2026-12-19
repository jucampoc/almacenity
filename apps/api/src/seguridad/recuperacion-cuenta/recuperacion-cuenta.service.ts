import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  ImpedimentoIndependencia,
  PerfilRecuperacion,
  RespuestaSolicitudEnviada,
  ResultadoRecuperacionCuenta,
  SolicitudCompletarRestablecimiento,
  SolicitudConfirmarRecuperacion,
  SolicitudRecuperacionCuenta,
} from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import {
  esFormatoDeToken,
  hashesCoinciden,
} from '../../plataforma/verificacion-correo/token-verificacion';
import { CodigosCuentaRepository } from '../codigos-cuenta/codigos-cuenta.repository';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { avisarDirecciones } from '../correos-recuperacion/avisar-direcciones';
import {
  condicionDeCorreo,
  direccionesDeAviso,
  type CuentaRecuperacion,
} from '../correos-recuperacion/correos-recuperacion.repository';
import { CorreosRecuperacionService } from '../correos-recuperacion/correos-recuperacion.service';
import { mensajeIndependencia } from '../correos-recuperacion/reglas-correos-recuperacion';
import { exigeMfa } from '../cuentas/activacion.service';
import { CentralCuentasService, type ContextoCentral } from '../cuentas/central-cuentas.service';
import { CuentasRepository, type EmpresaDeEnlace } from '../cuentas/cuentas.repository';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import { EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import {
  DemasiadosIntentosEnlace,
  LimitesEnlacesService,
} from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO, MENSAJE_ENVIO_NO_DISPONIBLE } from '../enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import {
  LimitesCuentasService,
  type IntentoCuenta,
} from '../limites-cuentas/limites-cuentas.service';
import { FactoresMfaService, type CodigoReconocido } from '../mfa/factores-mfa.service';
import { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import { MfaCuentaRepository } from '../mfa/mfa-cuenta.repository';
import { intentoMfa } from '../mfa/reglas-mfa';
import {
  generarCodigoRegistro,
  hashCodigoRegistro,
  MAXIMO_INTENTOS_CODIGO,
  VIGENCIA_CODIGO_REGISTRO_MS,
} from '../registro-clientes/reglas-registro-clientes';
import type { Transaccion } from '../seguridad.repository';
import { rechazadaPorReglas, RecuperacionCuentaRepository } from './recuperacion-cuenta.repository';
import {
  codigoGuardadoRequerido,
  exigeCodigoGuardado,
  MENSAJE_RECUPERACION_EN_REVISION,
  MENSAJE_RECUPERACION_NO_CONFIRMADA,
  MENSAJE_RECUPERACION_PEDIDA,
  PROPOSITO_RECUPERACION,
} from './reglas-recuperacion-cuenta';

const EMPRESA_DESCONOCIDA = 0;
const INVALIDADOS_AL_RECUPERAR: readonly PropositoEnlaceCuenta[] = [
  'recuperacion_cuenta',
  'restablecimiento_contrasena',
  'cambio_correo',
];

interface CodigoComprobado {
  recuperacionId: number;
  correoId: number;
  solicitadaEn: Date;
  perfil: PerfilRecuperacion;
  impedimento: ImpedimentoIndependencia | null;
}

interface CuentaRecuperada {
  usuarioId: number;
  correoAcceso: string;
  requiereMfa: boolean;
  avisados: string[];
}

class RecuperacionCambiada extends Error {}

function noConfirmada(): BadRequestException {
  return new BadRequestException(MENSAJE_RECUPERACION_NO_CONFIRMADA);
}

function enlaceNoValido(): BadRequestException {
  return new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
}

async function nuloSiCambio<T>(operacion: Promise<T>): Promise<T | null> {
  try {
    return await operacion;
  } catch (error) {
    if (error instanceof RecuperacionCambiada || rechazadaPorReglas(error)) {
      return null;
    }
    throw error;
  }
}

@Injectable()
export class RecuperacionCuentaService {
  constructor(
    private readonly central: CentralCuentasService,
    private readonly repositorio: RecuperacionCuentaRepository,
    private readonly cuentas: CuentasRepository,
    private readonly correos: CorreosRecuperacionService,
    private readonly codigos: CodigosCuentaRepository,
    private readonly enlaces: EnlacesCuentaService,
    private readonly envio: EnvioEnlacesService,
    private readonly limitesEnlaces: LimitesEnlacesService,
    private readonly limites: LimitesCuentasService,
    private readonly tareas: TareasCuentasService,
    private readonly factores: FactoresMfaService,
    private readonly mfa: MfaCuentaRepository,
    private readonly ingresosMfa: IngresosMfaService,
  ) {}

  async solicitar(
    solicitud: SolicitudRecuperacionCuenta,
    contexto: ContextoCentral,
  ): Promise<RespuestaSolicitudEnviada> {
    this.central.exigir(contexto);
    if (!this.envio.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
    await this.envio.exigirSinPausa();
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    await this.limitesEnlaces.registrarSolicitud({
      proposito: PROPOSITO_RECUPERACION,
      ip: contexto.ip,
      empresaId: empresa?.id ?? EMPRESA_DESCONOCIDA,
      correo,
    });
    if (empresa) {
      const abrirYEnviar = this.abrirYEnviar.bind(this);
      this.tareas.lanzar('recuperación solicitada', function () {
        return abrirYEnviar(empresa.id, correo);
      });
    }
    return { mensaje: MENSAJE_RECUPERACION_PEDIDA };
  }

  private async hayCapacidad(empresaId: number, correo: string): Promise<boolean> {
    try {
      await this.limitesEnlaces.registrarCapacidad({
        proposito: PROPOSITO_RECUPERACION,
        empresaId,
        correo,
      });
      return true;
    } catch (error) {
      if (!(error instanceof DemasiadosIntentosEnlace)) {
        throw error;
      }
      return false;
    }
  }

  private async abrirYEnviar(empresaId: number, correo: string): Promise<void> {
    const contacto = await this.repositorio.contacto(empresaId, correo);
    if (!contacto) {
      return;
    }
    const { correoId, usuarioId } = contacto;
    const cuenta: CuentaRecuperacion = { empresaId, usuarioId };
    const admitido = await this.correos.correoParaRecuperar(cuenta, correoId, new Date());
    if (!admitido || !(await this.hayCapacidad(empresaId, admitido.correo))) {
      return;
    }
    const codigo = generarCodigoRegistro();
    const venceEn = new Date(Date.now() + VIGENCIA_CODIGO_REGISTRO_MS);
    const { repositorio, codigos } = this;
    const abierta = await nuloSiCambio(
      repositorio.enEmpresa(empresaId, async function (tx) {
        if (
          !(await repositorio.bloquearCuenta(tx, cuenta)) ||
          (await repositorio.perfil(tx, usuarioId)) === null
        ) {
          return null;
        }
        const { impedimento } = await condicionDeCorreo(tx, usuarioId, admitido.correo);
        if (impedimento) {
          return 'no_disponible';
        }
        await repositorio.abrir(tx, cuenta, correoId);
        await codigos.emitir(
          tx,
          empresaId,
          usuarioId,
          PROPOSITO_RECUPERACION,
          hashCodigoRegistro(empresaId, usuarioId, codigo),
          VIGENCIA_CODIGO_REGISTRO_MS,
        );
        return 'abierta';
      }),
    );
    if (abierta === 'no_disponible') {
      await this.envio.avisar('recuperacion_no_disponible', admitido.correo);
    }
    if (abierta === 'abierta') {
      await this.envio.enviarCodigoRecuperacionCuenta(admitido.correo, codigo, venceEn);
    }
  }

  async confirmar(
    solicitud: SolicitudConfirmarRecuperacion,
    contexto: ContextoCentral,
  ): Promise<RespuestaSolicitudEnviada> {
    this.central.exigir(contexto);
    await this.envio.exigirSinPausa();
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const intento: IntentoCuenta = {
      operacion: 'verificacion_correo',
      ip: contexto.ip,
      empresa: solicitud.codigoEmpresa.trim().toLowerCase(),
      correo,
    };
    await this.limites.exigir(intento);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    const contacto = empresa ? await this.repositorio.contacto(empresa.id, correo) : null;
    const cuenta =
      empresa && contacto ? { empresaId: empresa.id, usuarioId: contacto.usuarioId } : null;
    const comprobado = cuenta
      ? await this.comprobarCodigo(cuenta, solicitud.codigo, contacto?.correoId ?? null, correo)
      : null;
    const admitido =
      cuenta && comprobado
        ? await this.correos.correoParaRecuperar(
            cuenta,
            comprobado.correoId,
            comprobado.solicitadaEn,
          )
        : null;
    if (!cuenta || !comprobado || !admitido) {
      await this.limites.registrarFallo(intento);
      throw noConfirmada();
    }
    if (comprobado.impedimento) {
      throw new ConflictException(mensajeIndependencia(comprobado.impedimento));
    }
    let guardado: CodigoReconocido | null = null;
    if (exigeCodigoGuardado(comprobado.perfil) || admitido.exigeCodigoGuardado) {
      if (!solicitud.codigoGuardado) {
        throw codigoGuardadoRequerido();
      }
      guardado = await this.reconocerGuardado(cuenta, solicitud.codigoGuardado, contexto.ip);
      if (!guardado) {
        await this.registrarIntento(cuenta);
        await this.limites.registrarFallo(intento);
        throw noConfirmada();
      }
    }
    const avisados = await this.registrarPruebas(cuenta, comprobado, solicitud.codigo, guardado);
    if (!avisados) {
      await this.limites.registrarFallo(intento);
      throw noConfirmada();
    }
    await this.limites.registrarExito(intento);
    avisarDirecciones(this.tareas, this.envio, 'recuperacion_solicitada', avisados);
    return {
      mensaje: MENSAJE_RECUPERACION_EN_REVISION,
      ...(guardado ? { codigoReemplazo: guardado.reemplazo } : {}),
    };
  }

  private comprobarCodigo(
    cuenta: CuentaRecuperacion,
    codigo: string,
    correoId: number | null,
    correo: string,
  ): Promise<CodigoComprobado | null> {
    const { repositorio } = this;
    const pendienteValido = this.pendienteValido.bind(this);
    return repositorio.enEmpresa(cuenta.empresaId, async function (tx) {
      if (!(await repositorio.bloquearCuenta(tx, cuenta))) {
        return null;
      }
      const abierta = await repositorio.sinPrueba(tx, cuenta);
      const perfil = await repositorio.perfil(tx, cuenta.usuarioId);
      if (!abierta || abierta.correoId !== correoId || !perfil) {
        return null;
      }
      if ((await pendienteValido(tx, cuenta, codigo)) === null) {
        return null;
      }
      const { impedimento } = await condicionDeCorreo(tx, cuenta.usuarioId, correo);
      return {
        recuperacionId: abierta.id,
        correoId: abierta.correoId,
        solicitadaEn: abierta.solicitadaEn,
        perfil,
        impedimento,
      };
    });
  }

  private async pendienteValido(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
    codigo: string,
  ): Promise<number | null> {
    const pendiente = await this.codigos.bloquearPendiente(
      tx,
      empresaId,
      usuarioId,
      PROPOSITO_RECUPERACION,
    );
    if (!pendiente) {
      return null;
    }
    const coincide = hashesCoinciden(
      pendiente.codigoHash,
      hashCodigoRegistro(empresaId, usuarioId, codigo),
    );
    if (pendiente.vigente && coincide) {
      return pendiente.id;
    }
    await this.codigos.registrarIntentoFallido(
      tx,
      pendiente.id,
      !pendiente.vigente || pendiente.intentos + 1 >= MAXIMO_INTENTOS_CODIGO,
    );
    return null;
  }

  private async registrarIntento(cuenta: CuentaRecuperacion): Promise<void> {
    const { codigos, repositorio } = this;
    await repositorio.enEmpresa(cuenta.empresaId, async function (tx) {
      const pendiente = await codigos.bloquearPendiente(
        tx,
        cuenta.empresaId,
        cuenta.usuarioId,
        PROPOSITO_RECUPERACION,
      );
      if (pendiente) {
        await codigos.registrarIntentoFallido(
          tx,
          pendiente.id,
          pendiente.intentos + 1 >= MAXIMO_INTENTOS_CODIGO,
        );
      }
    });
  }

  private async reconocerGuardado(
    cuenta: CuentaRecuperacion,
    codigo: string,
    ip: string,
  ): Promise<CodigoReconocido | null> {
    const intento = intentoMfa('verificacion_mfa', ip, cuenta.empresaId, cuenta.usuarioId);
    await this.limites.exigir(intento);
    const reconocido = await this.factores.reconocerCodigo(cuenta, codigo, true);
    if (!reconocido) {
      await this.limites.registrarFallo(intento);
      return null;
    }
    await this.limites.registrarExito(intento);
    return reconocido;
  }

  private async registrarPruebas(
    cuenta: CuentaRecuperacion,
    { recuperacionId }: CodigoComprobado,
    codigo: string,
    guardado: CodigoReconocido | null,
  ): Promise<string[] | null> {
    const { codigos, cuentas, repositorio } = this;
    const pendienteValido = this.pendienteValido.bind(this);
    async function registrar(tx: Transaccion): Promise<string[]> {
      if (!(await repositorio.bloquearCuenta(tx, cuenta))) {
        throw new RecuperacionCambiada();
      }
      const codigoId = await pendienteValido(tx, cuenta, codigo);
      const abierta = await repositorio.sinPrueba(tx, cuenta);
      if (codigoId === null || abierta?.id !== recuperacionId) {
        throw new RecuperacionCambiada();
      }
      await codigos.usar(tx, codigoId);
      await cuentas.invalidarPendientes(tx, cuenta.empresaId, cuenta.usuarioId, [
        PROPOSITO_RECUPERACION,
      ]);
      await repositorio.demostrar(tx, cuenta, recuperacionId);
      return direccionesDeAviso(tx, cuenta);
    }
    if (!guardado) {
      return nuloSiCambio(repositorio.enEmpresa(cuenta.empresaId, registrar));
    }
    const canje = await nuloSiCambio(this.factores.canjearCodigo(cuenta, guardado, registrar));
    return canje?.resultado ?? null;
  }

  async completar(
    solicitud: SolicitudCompletarRestablecimiento,
    contexto: ContextoCentral,
  ): Promise<ResultadoRecuperacionCuenta> {
    this.central.exigir(contexto);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (!empresa) {
      throw enlaceNoValido();
    }
    const limite = { proposito: PROPOSITO_RECUPERACION, ip: contexto.ip } as const;
    await this.limitesEnlaces.exigirConsumo(limite);
    if (!esFormatoDeToken(solicitud.token)) {
      await this.limitesEnlaces.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
    const hash = await hashearContrasenaCuenta(solicitud.contrasena);
    const recuperada = await this.aplicar(empresa, solicitud.token, hash);
    if (!recuperada) {
      await this.limitesEnlaces.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
    avisarDirecciones(this.tareas, this.envio, 'cuenta_recuperada', recuperada.avisados);
    const mfa = recuperada.requiereMfa
      ? await this.ingresosMfa.crear({
          empresaId: empresa.id,
          usuarioId: recuperada.usuarioId,
          metodo: 'central',
          verificacion: { hashVerificado: hash, hashNuevo: null },
        })
      : null;
    return {
      codigoEmpresa: empresa.codigoEmpresa,
      correoAcceso: recuperada.correoAcceso,
      mfa,
    };
  }

  private aplicar(
    { id: empresaId }: EmpresaDeEnlace,
    token: string,
    hash: string,
  ): Promise<CuentaRecuperada | null> {
    const { cuentas, enlaces, mfa, repositorio } = this;
    return nuloSiCambio(
      repositorio.enEmpresa(empresaId, async function (tx): Promise<CuentaRecuperada | null> {
        const consumido = await enlaces.consumir(
          { empresaId, proposito: PROPOSITO_RECUPERACION, token },
          tx,
        );
        if (!consumido) {
          return null;
        }
        const { usuarioId } = consumido;
        const cuenta: CuentaRecuperacion = { empresaId, usuarioId };
        if (!(await repositorio.completar(tx, usuarioId))) {
          throw new RecuperacionCambiada();
        }
        await mfa.retirarFactores(tx, cuenta);
        await cuentas.quitarVinculoGoogle(tx, empresaId, usuarioId);
        await cuentas.fijarContrasena(tx, empresaId, usuarioId, hash);
        await cuentas.invalidarPendientes(tx, empresaId, usuarioId, INVALIDADOS_AL_RECUPERAR);
        const requisitos = await cuentas.requisitos(tx, empresaId, usuarioId);
        if (!requisitos?.correo) {
          throw new RecuperacionCambiada();
        }
        return {
          usuarioId,
          correoAcceso: requisitos.correo,
          requiereMfa: exigeMfa(requisitos),
          avisados: await direccionesDeAviso(tx, cuenta),
        };
      }),
    );
  }
}
