import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  RespuestaSolicitudEnviada,
  ResultadoReclamoPerfil,
  SolicitudConfirmarReclamo,
  SolicitudReclamoPerfil,
  SolicitudReclamoPorCorreo,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { hashesCoinciden } from '../../plataforma/verificacion-correo/token-verificacion';
import { CodigosCuentaRepository } from '../../seguridad/codigos-cuenta/codigos-cuenta.repository';
import { TareasCuentasService } from '../../seguridad/cuentas/tareas-cuentas';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { MENSAJE_ENVIO_NO_DISPONIBLE } from '../../seguridad/enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import {
  LimitesCuentasService,
  type IntentoCuenta,
} from '../../seguridad/limites-cuentas/limites-cuentas.service';
import {
  generarCodigoRegistro,
  hashCodigoRegistro,
  MAXIMO_INTENTOS_CODIGO,
  VIGENCIA_CODIGO_REGISTRO_MS,
} from '../../seguridad/registro-clientes/reglas-registro-clientes';
import { digitosDe } from '../../seguridad/seguridad.service';
import { CompraRepository } from './compra.repository';
import { MENSAJE_COMPRA_SOLO_CLIENTES } from './compra.service';
import {
  MENSAJE_CUENTA_CON_PERFIL,
  MENSAJE_PERFIL_VINCULADO,
  MENSAJE_RECLAMO_CODIGO_NO_VALIDO,
  MENSAJE_RECLAMO_CODIGO_SOLICITADO,
  MENSAJE_RECLAMO_REGISTRADO,
} from './reglas-compra';
import type { Transaccion } from '../../seguridad/seguridad.repository';
import {
  ReclamosRepository,
  type CandidatoReclamo,
  type MotivoReclamo,
} from './reclamos.repository';

interface Evaluacion {
  motivo: MotivoReclamo;
  requiereSegundaAprobacion: boolean;
}

export function evaluarReclamo(candidatos: CandidatoReclamo[]): Evaluacion {
  if (candidatos.length === 0) {
    return { motivo: 'sin_coincidencia', requiereSegundaAprobacion: false };
  }
  const requiereSegundaAprobacion = candidatos.some(function (candidato) {
    return candidato.conPedidos;
  });
  const conflicto =
    candidatos.length > 1 ||
    candidatos[0].usuarioId !== null ||
    candidatos[0].separado ||
    candidatos[0].conPedidos ||
    candidatos[0].contactoCambiado ||
    !candidatos[0].activo;
  return {
    motivo: conflicto ? 'conflicto' : 'contacto_no_verificable',
    requiereSegundaAprobacion,
  };
}

@Injectable()
export class ReclamosService {
  constructor(
    private readonly repositorio: ReclamosRepository,
    private readonly compras: CompraRepository,
    private readonly codigos: CodigosCuentaRepository,
    private readonly limites: LimitesCuentasService,
    private readonly tareas: TareasCuentasService,
    private readonly envio: EnvioEnlacesService,
  ) {}

  private intento(usuario: UsuarioAutenticado, ip: string): IntentoCuenta {
    if (usuario.clase !== 'cliente') {
      throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES);
    }
    return {
      operacion: 'reclamo_perfil',
      ip,
      empresa: String(usuario.empresaId),
      correo: `cuenta:${usuario.sub}`,
    };
  }

  private async exigirSinPerfil(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<void> {
    if (await this.repositorio.tienePerfil(tx, empresaId, usuarioId)) {
      throw new ConflictException(MENSAJE_CUENTA_CON_PERFIL);
    }
  }

  private exigirReclamo(usuario: UsuarioAutenticado): Promise<void> {
    const exigir = this.exigirSinPerfil.bind(this);
    return this.repositorio.enEmpresa(usuario.empresaId, function (tx) {
      return exigir(tx, usuario.empresaId, usuario.sub);
    });
  }

  async porTelefono(
    usuario: UsuarioAutenticado,
    solicitud: SolicitudReclamoPerfil,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    const intento = this.intento(usuario, ip);
    await this.exigirReclamo(usuario);
    await this.limites.exigir(intento);
    await this.limites.registrarFallo(intento);
    const telefono = digitosDe(solicitud.telefono);
    const repositorio = this.repositorio;
    const compras = this.compras;
    const exigirSinPerfil = this.exigirSinPerfil.bind(this);
    await repositorio.enEmpresa(usuario.empresaId, async function (tx) {
      if (!(await compras.bloquearCuentaCliente(tx, usuario.sub))) {
        throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES);
      }
      await exigirSinPerfil(tx, usuario.empresaId, usuario.sub);
      const candidatos = await repositorio.candidatosPorTelefono(
        tx,
        usuario.empresaId,
        usuario.sub,
        telefono,
      );
      await repositorio.registrarCaso(tx, usuario.empresaId, {
        usuarioId: usuario.sub,
        clienteId: candidatos[0]?.id ?? null,
        telefono,
        ...evaluarReclamo(candidatos),
      });
    });
    return { mensaje: MENSAJE_RECLAMO_REGISTRADO };
  }

  async porCorreo(
    usuario: UsuarioAutenticado,
    solicitud: SolicitudReclamoPorCorreo,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    const intento = this.intento(usuario, ip);
    if (!this.envio.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
    await this.envio.exigirSinPausa();
    await this.exigirReclamo(usuario);
    await this.limites.exigir(intento);
    await this.limites.registrarFallo(intento);
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const emitir = this.emitir.bind(this);
    this.tareas.lanzar('reclamo de perfil', function () {
      return emitir(usuario, correo);
    });
    return { mensaje: MENSAJE_RECLAMO_CODIGO_SOLICITADO };
  }

  private async emitir(usuario: UsuarioAutenticado, correo: string): Promise<void> {
    const { empresaId, sub: usuarioId } = usuario;
    const repositorio = this.repositorio;
    const compras = this.compras;
    const codigos = this.codigos;
    const venceEn = new Date(Date.now() + VIGENCIA_CODIGO_REGISTRO_MS);
    const codigo = await repositorio.enEmpresa(empresaId, async function (tx) {
      if (
        !(await compras.bloquearCuentaCliente(tx, usuarioId)) ||
        (await repositorio.tienePerfil(tx, empresaId, usuarioId))
      ) {
        return null;
      }
      const candidatos = await repositorio.candidatosPorCorreo(tx, empresaId, usuarioId, correo);
      if (candidatos.length !== 1 || !candidatos[0].activo) {
        await repositorio.registrarCaso(tx, empresaId, {
          usuarioId,
          clienteId: candidatos[0]?.id ?? null,
          correo,
          ...evaluarReclamo(candidatos),
        });
        return null;
      }
      const perfil = await repositorio.bloquearPerfil(tx, empresaId, candidatos[0].id);
      if (perfil?.correoContacto !== correo) {
        return null;
      }
      const nuevo = generarCodigoRegistro();
      await codigos.emitir(
        tx,
        empresaId,
        usuarioId,
        'reclamo_perfil',
        hashCodigoRegistro(empresaId, usuarioId, nuevo),
        VIGENCIA_CODIGO_REGISTRO_MS,
        { clienteId: candidatos[0].id, correo },
      );
      return nuevo;
    });
    if (codigo) {
      await this.envio.enviarCodigoReclamo(correo, codigo, venceEn);
    }
  }

  async confirmar(
    usuario: UsuarioAutenticado,
    solicitud: SolicitudConfirmarReclamo,
    ip: string,
  ): Promise<ResultadoReclamoPerfil> {
    const intento = { ...this.intento(usuario, ip), soloVerificacion: true };
    await this.exigirReclamo(usuario);
    await this.limites.exigir(intento);
    const { empresaId, sub: usuarioId } = usuario;
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const repositorio = this.repositorio;
    const compras = this.compras;
    const codigos = this.codigos;
    const exigirSinPerfil = this.exigirSinPerfil.bind(this);
    const resultado = await repositorio.enEmpresa<'vinculado' | 'en_revision' | null>(
      empresaId,
      async function (tx) {
        if (!(await compras.bloquearCuentaCliente(tx, usuarioId))) {
          return null;
        }
        await exigirSinPerfil(tx, empresaId, usuarioId);
        const reclamado = await codigos.clientePendiente(
          tx,
          empresaId,
          usuarioId,
          'reclamo_perfil',
        );
        if (reclamado === null) {
          return null;
        }
        const perfil = await repositorio.bloquearPerfil(tx, empresaId, reclamado);
        const pendiente = await codigos.bloquearPendiente(
          tx,
          empresaId,
          usuarioId,
          'reclamo_perfil',
        );
        if (!pendiente) {
          return null;
        }
        const coincide = hashesCoinciden(
          pendiente.codigoHash,
          hashCodigoRegistro(empresaId, usuarioId, solicitud.codigo),
        );
        if (!pendiente.vigente || !coincide || pendiente.correo !== correo) {
          await codigos.registrarIntentoFallido(
            tx,
            pendiente.id,
            !pendiente.vigente || pendiente.intentos + 1 >= MAXIMO_INTENTOS_CODIGO,
          );
          return null;
        }
        await codigos.usar(tx, pendiente.id);
        if (!perfil || !perfil.activo || perfil.correoContacto !== correo) {
          return null;
        }
        const candidatos = await repositorio.candidatosPorCorreo(tx, empresaId, usuarioId, correo);
        const evaluacion = evaluarReclamo(candidatos);
        if (evaluacion.motivo === 'contacto_no_verificable') {
          await repositorio.vincular(tx, empresaId, perfil.id, usuarioId);
          return 'vinculado';
        }
        const reclamoId = await repositorio.registrarCaso(tx, empresaId, {
          usuarioId,
          clienteId: perfil.id,
          correo,
          motivo: 'conflicto',
          requiereSegundaAprobacion: evaluacion.requiereSegundaAprobacion,
        });
        await repositorio.registrarEvidencia(tx, empresaId, reclamoId, perfil.id);
        return 'en_revision';
      },
    );
    if (resultado === null) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_RECLAMO_CODIGO_NO_VALIDO);
    }
    await this.limites.registrarExito(intento);
    return {
      vinculado: resultado === 'vinculado',
      mensaje: resultado === 'vinculado' ? MENSAJE_PERFIL_VINCULADO : MENSAJE_RECLAMO_REGISTRADO,
    };
  }
}
