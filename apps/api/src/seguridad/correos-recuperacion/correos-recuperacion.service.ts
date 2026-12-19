import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  admiteCorreosRecuperacion,
  MAXIMO_CORREOS_RECUPERACION,
  requiereMfa,
  type EstadoCorreosRecuperacion,
  type RespuestaSolicitudEnviada,
  type SolicitudCorreoRecuperacion,
} from '@almacenity/tipos';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import { hashesCoinciden } from '../../plataforma/verificacion-correo/token-verificacion';
import { restriccionUnica, violaDireccionDeEmpresa } from '../../comun/prisma/restriccion-unica';
import { CodigosCuentaRepository } from '../codigos-cuenta/codigos-cuenta.repository';
import { enUsoPorOtraCuenta } from '../cuentas/direcciones-empresa';
import { ReautenticacionCuentaService } from '../cuentas/reautenticacion-cuenta.service';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import type { Transaccion } from '../seguridad.repository';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENVIO_NO_DISPONIBLE } from '../enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { SesionMfaActual } from '../mfa/gestion-mfa.service';
import { intentoMfa } from '../mfa/reglas-mfa';
import {
  generarCodigoRegistro,
  hashCodigoRegistro,
  MAXIMO_INTENTOS_CODIGO,
  VIGENCIA_CODIGO_REGISTRO_MS,
} from '../registro-clientes/reglas-registro-clientes';
import { avisarDirecciones } from './avisar-direcciones';
import {
  condicionDeCorreo,
  CorreosRecuperacionRepository,
  direccionesDeAviso,
  rechazadaPorIndependencia,
  type CondicionCorreo,
  type CuentaRecuperacion,
} from './correos-recuperacion.repository';
import {
  enmascararCorreo,
  impideRegistrar,
  mensajeIndependencia,
  MENSAJE_RECUPERACION_CODIGO_NO_VALIDO,
  MENSAJE_RECUPERACION_CORREO_ACCESO,
  MENSAJE_RECUPERACION_INEXISTENTE,
  MENSAJE_RECUPERACION_MAXIMO,
  MENSAJE_RECUPERACION_NO_APLICA,
  MENSAJE_RECUPERACION_NO_REGISTRADO,
  MENSAJE_RECUPERACION_PENDIENTE,
  MENSAJE_RECUPERACION_REPETIDO,
  MENSAJE_RECUPERACION_SESION_CENTRAL,
  MENSAJE_RECUPERACION_SIN_MFA,
  MENSAJE_RECUPERACION_SOLICITADO,
  MENSAJE_RECUPERACION_VERIFICADO,
  PROPOSITO_CORREO_RECUPERACION,
  situacionDe,
} from './reglas-correos-recuperacion';

export interface CorreoParaRecuperar {
  correo: string;
  exigeCodigoGuardado: boolean;
}

async function convertirDireccionOcupada<T>(operacion: Promise<T>): Promise<T> {
  try {
    return await operacion;
  } catch (error) {
    if (violaDireccionDeEmpresa(restriccionUnica(error)) || rechazadaPorIndependencia(error)) {
      throw new ConflictException(MENSAJE_RECUPERACION_NO_REGISTRADO);
    }
    throw error;
  }
}

async function exigirIndependencia(
  tx: Transaccion,
  usuarioId: number,
  correo: string,
  reemplaza: boolean,
): Promise<void> {
  const condicion = await condicionDeCorreo(tx, usuarioId, correo);
  if (reemplaza && condicion.recuperacionPendiente) {
    throw new ConflictException(MENSAJE_RECUPERACION_PENDIENTE);
  }
  if (condicion.impedimento && impideRegistrar(condicion.impedimento)) {
    throw new ConflictException(mensajeIndependencia(condicion.impedimento));
  }
}

@Injectable()
export class CorreosRecuperacionService {
  constructor(
    private readonly repositorio: CorreosRecuperacionRepository,
    private readonly codigos: CodigosCuentaRepository,
    private readonly reautenticacion: ReautenticacionCuentaService,
    private readonly limites: LimitesCuentasService,
    private readonly limitesEnlaces: LimitesEnlacesService,
    private readonly envio: EnvioEnlacesService,
    private readonly tareas: TareasCuentasService,
  ) {}

  private exigir({ usuario, sesionCuenta }: SesionMfaActual): CuentaRecuperacion {
    if (!admiteCorreosRecuperacion(usuario.clase)) {
      throw new ForbiddenException(MENSAJE_RECUPERACION_NO_APLICA);
    }
    if (!sesionCuenta) {
      throw new ForbiddenException(MENSAJE_RECUPERACION_SESION_CENTRAL);
    }
    return { empresaId: sesionCuenta.empresaId, usuarioId: sesionCuenta.usuarioId };
  }

  async estado(actual: SesionMfaActual): Promise<EstadoCorreosRecuperacion> {
    const cuenta = this.exigir(actual);
    const factores = await this.reautenticacion.factores(actual);
    const repositorio = this.repositorio;
    return repositorio.enEmpresa(cuenta.empresaId, async function (tx) {
      const vigentes = await repositorio.vigentes(tx, cuenta);
      const pendiente = await repositorio.pendiente(tx, cuenta);
      const venceEn = await repositorio.vencimientoCodigo(tx, cuenta);
      const ahora = new Date();
      const condiciones = new Map<number, CondicionCorreo>();
      for (const vigente of vigentes) {
        condiciones.set(vigente.id, await condicionDeCorreo(tx, cuenta.usuarioId, vigente.correo));
      }
      const general = await condicionDeCorreo(tx, cuenta.usuarioId, '');
      return {
        administradorUnico: general.administradorUnico
          ? { recuperacionPendiente: general.recuperacionPendiente }
          : null,
        correos: vigentes.map(function (vigente) {
          return {
            impedimento: condiciones.get(vigente.id)?.impedimento ?? null,
            id: vigente.id,
            correo: enmascararCorreo(vigente.correo),
            situacion: situacionDe(vigente, ahora),
            verificadoEn: vigente.verificadoEn.toISOString(),
            disponibleDesde: vigente.disponibleDesde.toISOString(),
            vigenteHasta: vigente.vigenteHasta?.toISOString() ?? null,
          };
        }),
        pendiente:
          pendiente && venceEn
            ? {
                correo: enmascararCorreo(pendiente.correo),
                reemplazaId: pendiente.reemplazaId,
                venceEn: venceEn.toISOString(),
              }
            : null,
        factores,
      };
    });
  }

  async solicitar(
    actual: SesionMfaActual,
    solicitud: SolicitudCorreoRecuperacion,
  ): Promise<RespuestaSolicitudEnviada> {
    const cuenta = this.exigir(actual);
    const { empresaId, usuarioId } = cuenta;
    const { usuario, peticion } = actual;
    if (solicitud.reautenticacion?.tipo === 'recuperacion') {
      throw new BadRequestException(MENSAJE_RECUPERACION_SIN_MFA);
    }
    if (!this.envio.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
    await this.envio.exigirSinPausa();
    const emision = intentoMfa('verificacion_correo', peticion.ip, empresaId, usuarioId);
    await this.limites.exigir(emision);
    const { conFactor } = await this.reautenticacion.verificar(actual, {
      contrasena: solicitud.contrasena,
      reautenticacion: solicitud.reautenticacion,
    });
    if (requiereMfa(usuario.clase, usuario.permisos) && !conFactor) {
      throw new ForbiddenException(MENSAJE_RECUPERACION_SIN_MFA);
    }
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const reemplazaId = solicitud.reemplazaId ?? null;
    await this.limites.registrarFallo(emision);
    await this.limitesEnlaces.registrarEmision({
      proposito: PROPOSITO_CORREO_RECUPERACION,
      ip: peticion.ip,
      empresaId,
      correo,
    });
    const codigo = generarCodigoRegistro();
    const venceEn = new Date(Date.now() + VIGENCIA_CODIGO_REGISTRO_MS);
    const repositorio = this.repositorio;
    const codigos = this.codigos;
    const registro = repositorio.enEmpresa(empresaId, async function (tx) {
      const bloqueada = await repositorio.bloquearCuenta(tx, cuenta);
      if (!bloqueada) {
        throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
      }
      if (bloqueada.correo === correo) {
        throw new ConflictException(MENSAJE_RECUPERACION_CORREO_ACCESO);
      }
      const actuales = (await repositorio.vigentes(tx, cuenta)).filter(function (vigente) {
        return vigente.vigenteHasta === null;
      });
      if (
        actuales.some(function (vigente) {
          return vigente.correo === correo;
        })
      ) {
        throw new ConflictException(MENSAJE_RECUPERACION_REPETIDO);
      }
      if (reemplazaId === null && actuales.length >= MAXIMO_CORREOS_RECUPERACION) {
        throw new ConflictException(MENSAJE_RECUPERACION_MAXIMO);
      }
      if (
        reemplazaId !== null &&
        !actuales.some(function (vigente) {
          return vigente.id === reemplazaId;
        })
      ) {
        throw new ConflictException(MENSAJE_RECUPERACION_INEXISTENTE);
      }
      await exigirIndependencia(tx, usuarioId, correo, reemplazaId !== null);
      await repositorio.registrarPendiente(tx, cuenta, correo, reemplazaId, conFactor);
      await codigos.emitir(
        tx,
        empresaId,
        usuarioId,
        PROPOSITO_CORREO_RECUPERACION,
        hashCodigoRegistro(empresaId, usuarioId, codigo),
        VIGENCIA_CODIGO_REGISTRO_MS,
      );
      return !(await enUsoPorOtraCuenta(tx, empresaId, correo, usuarioId));
    });
    const disponible = await convertirDireccionOcupada(registro);
    if (disponible) {
      await this.envio.enviarCodigoCorreoRecuperacion(correo, codigo, venceEn);
    } else {
      await this.envio.avisarDireccionNoDisponible(correo, venceEn);
    }
    return { mensaje: MENSAJE_RECUPERACION_SOLICITADO };
  }

  async confirmar(actual: SesionMfaActual, codigo: string): Promise<RespuestaSolicitudEnviada> {
    const cuenta = this.exigir(actual);
    const { empresaId, usuarioId } = cuenta;
    await this.envio.exigirSinPausa();
    const intento = intentoMfa('verificacion_correo', actual.peticion.ip, empresaId, usuarioId);
    await this.limites.exigir(intento);
    const repositorio = this.repositorio;
    const codigos = this.codigos;
    const operacion = repositorio.enEmpresa(empresaId, async function (tx) {
      const bloqueada = await repositorio.bloquearCuenta(tx, cuenta);
      const direccion = await repositorio.pendiente(tx, cuenta);
      const pendiente = await codigos.bloquearPendiente(
        tx,
        empresaId,
        usuarioId,
        PROPOSITO_CORREO_RECUPERACION,
      );
      if (!bloqueada || !direccion || !pendiente) {
        return null;
      }
      const coincide = hashesCoinciden(
        pendiente.codigoHash,
        hashCodigoRegistro(empresaId, usuarioId, codigo),
      );
      if (!pendiente.vigente || !coincide) {
        await codigos.registrarIntentoFallido(
          tx,
          pendiente.id,
          !pendiente.vigente || pendiente.intentos + 1 >= MAXIMO_INTENTOS_CODIGO,
        );
        return null;
      }
      if (bloqueada.correo === direccion.correo) {
        throw new ConflictException(MENSAJE_RECUPERACION_CORREO_ACCESO);
      }
      await exigirIndependencia(tx, usuarioId, direccion.correo, direccion.reemplazaId !== null);
      const anteriores = await direccionesDeAviso(tx, cuenta);
      await codigos.usar(tx, pendiente.id);
      await repositorio.verificar(tx, cuenta, direccion);
      return {
        destinatarios: [...new Set([...anteriores, direccion.correo])],
        reemplazo: direccion.reemplazaId !== null,
      };
    });
    const avisados = await convertirDireccionOcupada(operacion);
    if (!avisados) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_RECUPERACION_CODIGO_NO_VALIDO);
    }
    await this.limites.registrarExito(intento);
    avisarDirecciones(
      this.tareas,
      this.envio,
      avisados.reemplazo ? 'correo_recuperacion_cambiado' : 'correo_recuperacion_agregado',
      avisados.destinatarios,
    );
    return { mensaje: MENSAJE_RECUPERACION_VERIFICADO };
  }

  async correoParaRecuperar(
    cuenta: CuentaRecuperacion,
    correoId: number,
    solicitadaEn: Date,
  ): Promise<CorreoParaRecuperar | null> {
    const admisible = await this.repositorio.admisible(cuenta, correoId, solicitadaEn);
    return admisible
      ? {
          correo: admisible.correo,
          exigeCodigoGuardado: requiereMfa(admisible.clase, admisible.permisos),
        }
      : null;
  }
}
