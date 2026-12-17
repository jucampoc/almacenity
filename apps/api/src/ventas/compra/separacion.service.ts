import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  EstadoSeparacionPerfil,
  RespuestaSolicitudEnviada,
  SolicitudConfirmarSeparacion,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { hashesCoinciden } from '../../plataforma/verificacion-correo/token-verificacion';
import { CapacidadCorreoService } from '../../seguridad/capacidad-correo/capacidad-correo.service';
import { CodigosCuentaRepository } from '../../seguridad/codigos-cuenta/codigos-cuenta.repository';
import {
  ReautenticacionCuentaService,
  type CredencialesReautenticacion,
} from '../../seguridad/cuentas/reautenticacion-cuenta.service';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { MENSAJE_ENVIO_NO_DISPONIBLE } from '../../seguridad/enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { LimitesCuentasService } from '../../seguridad/limites-cuentas/limites-cuentas.service';
import type { FactorComprobado, SesionMfaActual } from '../../seguridad/mfa/gestion-mfa.service';
import type { Transaccion } from '../../seguridad/seguridad.repository';
import { intentoMfa } from '../../seguridad/mfa/reglas-mfa';
import {
  generarCodigoRegistro,
  hashCodigoRegistro,
  MAXIMO_INTENTOS_CODIGO,
  VIGENCIA_CODIGO_REGISTRO_MS,
} from '../../seguridad/registro-clientes/reglas-registro-clientes';
import { MENSAJE_COMPRA_SOLO_CLIENTES } from './compra.service';
import {
  MENSAJE_RECLAMO_CODIGO_NO_VALIDO,
  MENSAJE_SEPARACION_CONFIRMADA,
  MENSAJE_SEPARACION_EN_REVISION,
  MENSAJE_SEPARACION_RETIRADA,
  MENSAJE_SEPARACION_SIN_CORREO,
  MENSAJE_SEPARACION_SIN_PENDIENTE,
  MENSAJE_SEPARACION_SIN_PERFIL,
  MENSAJE_SEPARACION_SOLICITADA,
} from './reglas-compra';
import { SeparacionRepository } from './separacion.repository';

const PROPOSITO = 'separacion_perfil';

function respuestaCon(mensaje: string, factor?: FactorComprobado): RespuestaSolicitudEnviada {
  return factor?.codigoReemplazo
    ? { mensaje, codigoReemplazo: factor.codigoReemplazo }
    : { mensaje };
}

@Injectable()
export class SeparacionService {
  constructor(
    private readonly repositorio: SeparacionRepository,
    private readonly codigos: CodigosCuentaRepository,
    private readonly limites: LimitesCuentasService,
    private readonly envio: EnvioEnlacesService,
    private readonly reautenticacion: ReautenticacionCuentaService,
    private readonly capacidad: CapacidadCorreoService,
  ) {}

  private exigirCliente(usuario: UsuarioAutenticado): void {
    if (usuario.clase !== 'cliente') {
      throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES);
    }
  }

  private enTransaccion<T>(
    empresaId: number,
    factor: FactorComprobado | undefined,
    operacion: (tx: Transaccion) => Promise<T>,
  ): Promise<T> {
    return factor
      ? factor.enTransaccion(operacion)
      : this.repositorio.enEmpresa(empresaId, operacion);
  }

  async estado(actual: SesionMfaActual): Promise<EstadoSeparacionPerfil> {
    const usuario = actual.usuario;
    this.exigirCliente(usuario);
    const factores = await this.reautenticacion.factores(actual);
    const { empresaId, sub: usuarioId } = usuario;
    const repositorio = this.repositorio;
    return repositorio.enEmpresa(empresaId, async function (tx) {
      const clienteId = await repositorio.perfilDeCuenta(tx, empresaId, usuarioId);
      const vigente =
        clienteId === null
          ? null
          : await repositorio.solicitudVigente(tx, empresaId, usuarioId, clienteId);
      return {
        conPerfil: clienteId !== null,
        estado: vigente ? (vigente.confirmadaEn ? 'en_revision' : 'sin_confirmar') : null,
        solicitadaEn: vigente?.solicitadaEn.toISOString() ?? null,
        confirmadaEn: vigente?.confirmadaEn?.toISOString() ?? null,
        factores,
      };
    });
  }

  async solicitar(
    actual: SesionMfaActual,
    credenciales: CredencialesReautenticacion,
  ): Promise<RespuestaSolicitudEnviada> {
    const usuario = actual.usuario;
    this.exigirCliente(usuario);
    if (!this.envio.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
    await this.envio.exigirSinPausa();
    const { empresaId, sub: usuarioId } = usuario;
    const repositorio = this.repositorio;
    const codigos = this.codigos;
    const envio = intentoMfa('verificacion_correo', actual.peticion.ip, empresaId, usuarioId);
    await this.limites.exigir(envio);
    const { conFactor, factor } = await this.reautenticacion.verificar(actual, credenciales);
    await this.limites.registrarFallo(envio);
    await this.capacidad.reservarGlobal('separacion_perfil');
    const codigo = generarCodigoRegistro();
    const venceEn = new Date(Date.now() + VIGENCIA_CODIGO_REGISTRO_MS);
    const destinatario = await this.enTransaccion(empresaId, factor, async function (tx) {
      const cuenta = await repositorio.bloquearCuenta(tx, empresaId, usuarioId);
      if (!cuenta) {
        throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES);
      }
      if (cuenta.clienteId === null) {
        throw new ConflictException(MENSAJE_SEPARACION_SIN_PERFIL);
      }
      if (!cuenta.correo || !cuenta.correoVerificadoEn) {
        throw new ConflictException(MENSAJE_SEPARACION_SIN_CORREO);
      }
      const vigente = await repositorio.solicitudVigente(
        tx,
        empresaId,
        usuarioId,
        cuenta.clienteId,
      );
      if (vigente?.confirmadaEn) {
        throw new ConflictException(MENSAJE_SEPARACION_EN_REVISION);
      }
      await repositorio.registrar(tx, empresaId, usuarioId, cuenta.clienteId, conFactor);
      await codigos.emitir(
        tx,
        empresaId,
        usuarioId,
        PROPOSITO,
        hashCodigoRegistro(empresaId, usuarioId, codigo),
        VIGENCIA_CODIGO_REGISTRO_MS,
      );
      return normalizarCorreoCuenta(cuenta.correo);
    });
    await this.envio.enviarCodigoSeparacion(destinatario, codigo, venceEn);
    return respuestaCon(MENSAJE_SEPARACION_SOLICITADA, factor);
  }

  async confirmar(
    usuario: UsuarioAutenticado,
    solicitud: SolicitudConfirmarSeparacion,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    this.exigirCliente(usuario);
    const { empresaId, sub: usuarioId } = usuario;
    const repositorio = this.repositorio;
    const codigos = this.codigos;
    const intento = intentoMfa('verificacion_correo', ip, empresaId, usuarioId);
    await this.limites.exigir(intento);
    const confirmada = await repositorio.enEmpresa(empresaId, async function (tx) {
      const cuenta = await repositorio.bloquearCuenta(tx, empresaId, usuarioId);
      if (!cuenta || cuenta.clienteId === null) {
        return false;
      }
      const vigente = await repositorio.solicitudVigente(
        tx,
        empresaId,
        usuarioId,
        cuenta.clienteId,
      );
      const pendiente = await codigos.bloquearPendiente(tx, empresaId, usuarioId, PROPOSITO);
      if (!pendiente || !vigente || vigente.confirmadaEn) {
        return false;
      }
      const mismoCorreo =
        cuenta.correoVerificadoEn !== null && cuenta.correoVerificadoEn <= vigente.solicitadaEn;
      const coincide = hashesCoinciden(
        pendiente.codigoHash,
        hashCodigoRegistro(empresaId, usuarioId, solicitud.codigo),
      );
      if (!pendiente.vigente || !mismoCorreo || !coincide) {
        await codigos.registrarIntentoFallido(
          tx,
          pendiente.id,
          !pendiente.vigente || !mismoCorreo || pendiente.intentos + 1 >= MAXIMO_INTENTOS_CODIGO,
        );
        return false;
      }
      await codigos.usar(tx, pendiente.id);
      await repositorio.confirmar(tx, vigente.id);
      return true;
    });
    if (!confirmada) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_RECLAMO_CODIGO_NO_VALIDO);
    }
    await this.limites.registrarExito(intento);
    return { mensaje: MENSAJE_SEPARACION_CONFIRMADA };
  }

  async retirar(
    actual: SesionMfaActual,
    credenciales: CredencialesReautenticacion,
  ): Promise<RespuestaSolicitudEnviada> {
    const usuario = actual.usuario;
    this.exigirCliente(usuario);
    const { empresaId, sub: usuarioId } = usuario;
    const repositorio = this.repositorio;
    const codigos = this.codigos;
    const { factor } = await this.reautenticacion.verificar(actual, credenciales);
    await this.enTransaccion(empresaId, factor, async function (tx) {
      const cuenta = await repositorio.bloquearCuenta(tx, empresaId, usuarioId);
      const vigente =
        !cuenta || cuenta.clienteId === null
          ? null
          : await repositorio.solicitudVigente(tx, empresaId, usuarioId, cuenta.clienteId);
      if (!vigente) {
        throw new ConflictException(MENSAJE_SEPARACION_SIN_PENDIENTE);
      }
      await repositorio.retirar(tx, vigente.id, usuarioId);
      await codigos.invalidarPendientes(tx, empresaId, usuarioId, PROPOSITO);
    });
    return respuestaCon(MENSAJE_SEPARACION_RETIRADA, factor);
  }
}
