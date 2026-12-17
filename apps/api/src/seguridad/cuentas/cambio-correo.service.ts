import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  requiereMfa,
  RUTA_CONFIRMAR_CORREO,
  type RespuestaSolicitudEnviada,
  type SolicitudCambioCorreo,
  type SolicitudEnlaceCuenta,
} from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import { restriccionUnica, violaDireccionDeEmpresa } from '../../comun/prisma/restriccion-unica';
import {
  calcularHashToken,
  esFormatoDeToken,
} from '../../plataforma/verificacion-correo/token-verificacion';
import { avisarDirecciones } from '../correos-recuperacion/avisar-direcciones';
import { direccionesDeAviso } from '../correos-recuperacion/correos-recuperacion.repository';
import { verificarContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { EnlaceNoEmitido, EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO } from '../enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import {
  GestionMfaService,
  type FactorComprobado,
  type SesionMfaActual,
} from '../mfa/gestion-mfa.service';
import { intentoMfa } from '../mfa/reglas-mfa';
import {
  CentralCuentasService,
  MENSAJE_ENLACES_NO_DISPONIBLES,
  type ContextoCentral,
} from './central-cuentas.service';
import { CuentasRepository } from './cuentas.repository';
import {
  MENSAJE_CAMBIO_CORREO_SOLICITADO,
  MENSAJE_CORREO_CAMBIADO,
  MENSAJE_REAUTENTICACION_CORREO,
} from './mensajes-cuentas';
import { TareasCuentasService } from './tareas-cuentas';

const PROPOSITO: PropositoEnlaceCuenta = 'cambio_correo';

function enlaceNoValido(): BadRequestException {
  return new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
}

async function sinCorreoOcupado<T>(operacion: Promise<T>): Promise<T | null> {
  try {
    return await operacion;
  } catch (error) {
    const restriccion = restriccionUnica(error);
    if (restriccion?.tabla === 'usuarios' || violaDireccionDeEmpresa(restriccion)) {
      return null;
    }
    throw error;
  }
}

@Injectable()
export class CambioCorreoService {
  constructor(
    private readonly central: CentralCuentasService,
    private readonly repositorio: CuentasRepository,
    private readonly enlaces: EnlacesCuentaService,
    private readonly envio: EnvioEnlacesService,
    private readonly limitesEnlaces: LimitesEnlacesService,
    private readonly limitesCuentas: LimitesCuentasService,
    private readonly gestionMfa: GestionMfaService,
    private readonly tareas: TareasCuentasService,
  ) {}

  private async reautenticar(
    actual: SesionMfaActual,
    solicitud: SolicitudCambioCorreo,
  ): Promise<FactorComprobado | null> {
    const usuario = actual.usuario;
    const intento = intentoMfa(
      'reautenticacion',
      actual.peticion.ip,
      usuario.empresaId,
      usuario.sub,
    );
    await this.limitesCuentas.exigir(intento);
    const hash = await this.repositorio.hashDeCuenta(usuario.empresaId, usuario.sub);
    const verificacion = await verificarContrasenaCuenta(solicitud.contrasena, hash);
    if (!hash || !verificacion.valida) {
      await this.limitesCuentas.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_REAUTENTICACION_CORREO);
    }
    let factor: FactorComprobado | null = null;
    if (requiereMfa(usuario.clase, usuario.permisos)) {
      if (!solicitud.reautenticacion) {
        await this.limitesCuentas.registrarFallo(intento);
        throw new BadRequestException(MENSAJE_REAUTENTICACION_CORREO);
      }
      factor = await this.gestionMfa.verificarReautenticacion(actual, solicitud.reautenticacion);
    }
    await this.limitesCuentas.registrarExito(intento);
    return factor;
  }

  async solicitar(
    actual: SesionMfaActual,
    solicitud: SolicitudCambioCorreo,
  ): Promise<RespuestaSolicitudEnviada> {
    if (!this.central.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENLACES_NO_DISPONIBLES);
    }
    const usuario = actual.usuario;
    if (!usuario) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    await this.envio.exigirSinPausa();
    const factor = await this.reautenticar(actual, solicitud);
    const empresaId = usuario.empresaId;
    const correoNuevo = normalizarCorreoCuenta(solicitud.correoNuevo);
    await this.limitesEnlaces.registrarEmision({
      proposito: PROPOSITO,
      ip: actual.peticion.ip,
      empresaId,
      correo: correoNuevo,
    });
    await factor?.enTransaccion(function () {
      return Promise.resolve();
    });
    const emitirYEnviar = this.emitirYEnviar.bind(this);
    this.tareas.lanzar('cambio de correo solicitado', function () {
      return emitirYEnviar(empresaId, usuario.sub, correoNuevo);
    });
    return {
      mensaje: MENSAJE_CAMBIO_CORREO_SOLICITADO,
      ...(factor?.codigoReemplazo && { codigoReemplazo: factor.codigoReemplazo }),
    };
  }

  private async emitirYEnviar(
    empresaId: number,
    usuarioId: number,
    correoNuevo: string,
  ): Promise<void> {
    const repositorio = this.repositorio;
    const enlaces = this.enlaces;
    const emision = await repositorio.enEmpresa(empresaId, async function (tx) {
      const codigoEmpresa = await repositorio.codigoDeEmpresa(tx, empresaId);
      const anterior = await repositorio.correoDeCuenta(tx, empresaId, usuarioId);
      if (!codigoEmpresa) {
        return null;
      }
      try {
        const enlace = await enlaces.emitir(
          { empresaId, usuarioId, proposito: PROPOSITO, correoNuevo },
          tx,
        );
        return {
          enlace,
          codigoEmpresa,
          avisados: [
            ...(anterior ? [normalizarCorreoCuenta(anterior)] : []),
            ...(await direccionesDeAviso(tx, { empresaId, usuarioId })),
          ],
        };
      } catch (error) {
        if (error instanceof EnlaceNoEmitido) {
          return null;
        }
        throw error;
      }
    });
    if (!emision) {
      return;
    }
    await this.envio.enviar({
      proposito: PROPOSITO,
      destinatario: emision.enlace.correo,
      base: this.central.baseEnlace(RUTA_CONFIRMAR_CORREO, emision.codigoEmpresa),
      token: emision.enlace.token,
      venceEn: emision.enlace.venceEn,
    });
    avisarDirecciones(this.tareas, this.envio, 'cambio_correo_solicitado', emision.avisados);
  }

  async confirmar(
    solicitud: SolicitudEnlaceCuenta,
    contexto: ContextoCentral,
  ): Promise<RespuestaSolicitudEnviada> {
    this.central.exigir(contexto);
    await this.envio.exigirSinPausa();
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (!empresa) {
      throw enlaceNoValido();
    }
    const limite = { proposito: PROPOSITO, ip: contexto.ip };
    await this.limitesEnlaces.exigirConsumo(limite);
    if (!esFormatoDeToken(solicitud.token)) {
      await this.limitesEnlaces.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
    const repositorio = this.repositorio;
    const enlaces = this.enlaces;
    const operacion = repositorio.enEmpresa(empresa.id, async function (tx) {
      const correo = await repositorio.correoDeEnlace(
        tx,
        empresa.id,
        calcularHashToken(solicitud.token),
      );
      const consumido = await enlaces.consumir(
        { empresaId: empresa.id, proposito: PROPOSITO, token: solicitud.token },
        tx,
      );
      if (!consumido) {
        return null;
      }
      const vigentes = await direccionesDeAviso(tx, {
        empresaId: empresa.id,
        usuarioId: consumido.usuarioId,
      });
      return [
        ...(correo ? [normalizarCorreoCuenta(correo)] : []),
        ...vigentes.filter(function (direccion) {
          return direccion !== consumido.correo;
        }),
      ];
    });
    const avisados = await sinCorreoOcupado(operacion);
    if (!avisados) {
      await this.limitesEnlaces.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
    avisarDirecciones(this.tareas, this.envio, 'correo_cambiado', avisados);
    return { mensaje: MENSAJE_CORREO_CAMBIADO };
  }
}
