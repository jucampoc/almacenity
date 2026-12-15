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
  SolicitudSeparacionPerfil,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { hashesCoinciden } from '../../plataforma/verificacion-correo/token-verificacion';
import { CodigosCuentaRepository } from '../../seguridad/codigos-cuenta/codigos-cuenta.repository';
import { verificarContrasenaCuenta } from '../../seguridad/contrasenas/contrasena-cuenta';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { MENSAJE_ENVIO_NO_DISPONIBLE } from '../../seguridad/enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { LimitesCuentasService } from '../../seguridad/limites-cuentas/limites-cuentas.service';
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
  MENSAJE_SEPARACION_REAUTENTICACION,
  MENSAJE_SEPARACION_SIN_CORREO,
  MENSAJE_SEPARACION_SIN_PERFIL,
  MENSAJE_SEPARACION_SOLICITADA,
} from './reglas-compra';
import { SeparacionRepository } from './separacion.repository';

const PROPOSITO = 'separacion_perfil';

@Injectable()
export class SeparacionService {
  constructor(
    private readonly repositorio: SeparacionRepository,
    private readonly codigos: CodigosCuentaRepository,
    private readonly limites: LimitesCuentasService,
    private readonly envio: EnvioEnlacesService,
  ) {}

  private exigirCliente(usuario: UsuarioAutenticado): void {
    if (usuario.clase !== 'cliente') {
      throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES);
    }
  }

  async estado(usuario: UsuarioAutenticado): Promise<EstadoSeparacionPerfil> {
    this.exigirCliente(usuario);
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
      };
    });
  }

  async solicitar(
    usuario: UsuarioAutenticado,
    solicitud: SolicitudSeparacionPerfil,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    this.exigirCliente(usuario);
    if (!this.envio.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
    const { empresaId, sub: usuarioId } = usuario;
    const repositorio = this.repositorio;
    const codigos = this.codigos;
    const intento = intentoMfa('reautenticacion', ip, empresaId, usuarioId);
    await this.limites.exigir(intento);
    const envio = intentoMfa('verificacion_correo', ip, empresaId, usuarioId);
    await this.limites.exigir(envio);
    const hash = await repositorio.contrasenaHash(empresaId, usuarioId);
    const verificacion = await verificarContrasenaCuenta(solicitud.contrasena, hash);
    if (!hash || !verificacion.valida) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_SEPARACION_REAUTENTICACION);
    }
    await this.limites.registrarExito(intento);
    await this.limites.registrarFallo(envio);
    const codigo = generarCodigoRegistro();
    const destinatario = await repositorio.enEmpresa(empresaId, async function (tx) {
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
      await repositorio.registrar(tx, empresaId, usuarioId, cuenta.clienteId);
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
    await this.envio.enviarCodigoSeparacion(destinatario, codigo);
    return { mensaje: MENSAJE_SEPARACION_SOLICITADA };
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
}
