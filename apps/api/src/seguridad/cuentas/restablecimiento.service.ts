import { BadRequestException, Injectable } from '@nestjs/common';
import {
  RUTA_RESTABLECER_CONTRASENA,
  type RespuestaSolicitudEnviada,
  type SolicitudCompletarRestablecimiento,
  type SolicitudRestablecimientoPropio,
} from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { esFormatoDeToken } from '../../plataforma/verificacion-correo/token-verificacion';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { EnlaceNoEmitido, EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO } from '../enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { CentralCuentasService, type ContextoCentral } from './central-cuentas.service';
import { CuentasRepository } from './cuentas.repository';
import { MENSAJE_RESTABLECIMIENTO_SOLICITADO } from './mensajes-cuentas';
import { TareasCuentasService } from './tareas-cuentas';

const PROPOSITO: PropositoEnlaceCuenta = 'restablecimiento_contrasena';
const INVALIDADOS_AL_RESTABLECER: readonly PropositoEnlaceCuenta[] = [
  'restablecimiento_contrasena',
  'cambio_correo',
];
const EMPRESA_DESCONOCIDA = 0;

function enlaceNoValido(): BadRequestException {
  return new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
}

@Injectable()
export class RestablecimientoService {
  constructor(
    private readonly central: CentralCuentasService,
    private readonly repositorio: CuentasRepository,
    private readonly enlaces: EnlacesCuentaService,
    private readonly envio: EnvioEnlacesService,
    private readonly limites: LimitesEnlacesService,
    private readonly tareas: TareasCuentasService,
  ) {}

  async solicitar(
    solicitud: SolicitudRestablecimientoPropio,
    contexto: ContextoCentral,
  ): Promise<RespuestaSolicitudEnviada> {
    this.central.exigir(contexto);
    await this.envio.exigirSinPausa();
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    await this.limites.registrarEmision({
      proposito: PROPOSITO,
      ip: contexto.ip,
      empresaId: empresa?.id ?? EMPRESA_DESCONOCIDA,
      correo,
    });
    if (empresa) {
      const emitirYEnviar = this.emitirYEnviar.bind(this);
      this.tareas.lanzar('restablecimiento solicitado', function () {
        return emitirYEnviar(empresa.id, empresa.codigoEmpresa, correo);
      });
    }
    return { mensaje: MENSAJE_RESTABLECIMIENTO_SOLICITADO };
  }

  private async emitirYEnviar(
    empresaId: number,
    codigoEmpresa: string,
    correo: string,
  ): Promise<void> {
    const usuarioId = await this.repositorio.cuentaParaRestablecer(empresaId, correo);
    if (usuarioId === null) {
      return;
    }
    const enlaces = this.enlaces;
    const enlace = await this.repositorio.enEmpresa(empresaId, async function (tx) {
      try {
        return await enlaces.emitir({ empresaId, usuarioId, proposito: PROPOSITO }, tx);
      } catch (error) {
        if (error instanceof EnlaceNoEmitido) {
          return null;
        }
        throw error;
      }
    });
    if (!enlace) {
      return;
    }
    await this.envio.enviar({
      proposito: PROPOSITO,
      destinatario: enlace.correo,
      base: this.central.baseEnlace(RUTA_RESTABLECER_CONTRASENA, codigoEmpresa),
      token: enlace.token,
      venceEn: enlace.venceEn,
    });
  }

  async completar(
    solicitud: SolicitudCompletarRestablecimiento,
    contexto: ContextoCentral,
  ): Promise<void> {
    this.central.exigir(contexto);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (!empresa) {
      throw enlaceNoValido();
    }
    const limite = { proposito: PROPOSITO, ip: contexto.ip, empresaId: empresa.id };
    await this.limites.exigirConsumo(limite);
    if (!esFormatoDeToken(solicitud.token)) {
      await this.limites.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
    const hash = await hashearContrasenaCuenta(solicitud.contrasena);
    const repositorio = this.repositorio;
    const enlaces = this.enlaces;
    const completado = await repositorio.enEmpresa(empresa.id, async function (tx) {
      const consumido = await enlaces.consumir(
        { empresaId: empresa.id, proposito: PROPOSITO, token: solicitud.token },
        tx,
      );
      if (!consumido) {
        return false;
      }
      await repositorio.fijarContrasena(tx, empresa.id, consumido.usuarioId, hash);
      await repositorio.invalidarPendientes(
        tx,
        empresa.id,
        consumido.usuarioId,
        INVALIDADOS_AL_RESTABLECER,
      );
      return true;
    });
    if (!completado) {
      await this.limites.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
  }
}
