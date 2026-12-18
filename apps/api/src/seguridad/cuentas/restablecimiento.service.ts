import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  RUTA_RESTABLECER_CONTRASENA,
  type RespuestaSolicitudEnviada,
  type ResultadoRestablecimiento,
  type SolicitudCompletarRestablecimiento,
  type SolicitudRestablecimientoPropio,
} from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { esFormatoDeToken } from '../../plataforma/verificacion-correo/token-verificacion';
import { avisarDirecciones } from '../correos-recuperacion/avisar-direcciones';
import { direccionesDeAviso } from '../correos-recuperacion/correos-recuperacion.repository';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { EnlaceNoEmitido, EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import {
  DemasiadosIntentosEnlace,
  LimitesEnlacesService,
} from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO } from '../enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import { exigeMfa } from './activacion.service';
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

interface Restablecida {
  usuarioId: number;
  correo: string;
  requiereMfa: boolean;
  avisados: string[];
}

@Injectable()
export class RestablecimientoService {
  private readonly registro = new Logger('Restablecimiento');

  constructor(
    private readonly central: CentralCuentasService,
    private readonly repositorio: CuentasRepository,
    private readonly enlaces: EnlacesCuentaService,
    private readonly envio: EnvioEnlacesService,
    private readonly limites: LimitesEnlacesService,
    private readonly tareas: TareasCuentasService,
    private readonly limitesCuentas: LimitesCuentasService,
    private readonly ingresosMfa: IngresosMfaService,
  ) {}

  async solicitar(
    solicitud: SolicitudRestablecimientoPropio,
    contexto: ContextoCentral,
  ): Promise<RespuestaSolicitudEnviada> {
    this.central.exigir(contexto);
    await this.envio.exigirSinPausa();
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    await this.limites.registrarSolicitud({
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

  private async hayCapacidad(empresaId: number, correo: string): Promise<boolean> {
    try {
      await this.limites.registrarCapacidad({ proposito: PROPOSITO, empresaId, correo });
      return true;
    } catch (error) {
      if (!(error instanceof DemasiadosIntentosEnlace)) {
        throw error;
      }
      return false;
    }
  }

  private async emitirYEnviar(
    empresaId: number,
    codigoEmpresa: string,
    correo: string,
  ): Promise<void> {
    const usuarioId = await this.repositorio.cuentaParaRestablecer(empresaId, correo);
    if (usuarioId === null || !(await this.hayCapacidad(empresaId, correo))) {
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
  ): Promise<ResultadoRestablecimiento> {
    this.central.exigir(contexto);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (!empresa) {
      throw enlaceNoValido();
    }
    const limite = { proposito: PROPOSITO, ip: contexto.ip };
    await this.limites.exigirConsumo(limite);
    if (!esFormatoDeToken(solicitud.token)) {
      await this.limites.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
    const hash = await hashearContrasenaCuenta(solicitud.contrasena);
    const repositorio = this.repositorio;
    const enlaces = this.enlaces;
    const completado = await repositorio.enEmpresa<Restablecida | null>(
      empresa.id,
      async function (tx) {
        const consumido = await enlaces.consumir(
          { empresaId: empresa.id, proposito: PROPOSITO, token: solicitud.token },
          tx,
        );
        if (!consumido) {
          return null;
        }
        await repositorio.fijarContrasena(tx, empresa.id, consumido.usuarioId, hash);
        const teniaGoogle = await repositorio.quitarVinculoGoogle(
          tx,
          empresa.id,
          consumido.usuarioId,
        );
        await repositorio.invalidarPendientes(
          tx,
          empresa.id,
          consumido.usuarioId,
          INVALIDADOS_AL_RESTABLECER,
        );
        const requisitos = await repositorio.requisitos(tx, empresa.id, consumido.usuarioId);
        if (!requisitos) {
          throw new Error('La cuenta desapareció durante el restablecimiento.');
        }
        return {
          usuarioId: consumido.usuarioId,
          correo: consumido.correo,
          requiereMfa: exigeMfa(requisitos),
          avisados: teniaGoogle
            ? await direccionesDeAviso(tx, {
                empresaId: empresa.id,
                usuarioId: consumido.usuarioId,
              })
            : [],
        };
      },
    );
    if (!completado) {
      await this.limites.registrarFalloConsumo(limite);
      throw enlaceNoValido();
    }
    avisarDirecciones(this.tareas, this.envio, 'google_retirado', completado.avisados);
    if (completado.requiereMfa) {
      const mfa = await this.ingresosMfa.crear({
        empresaId: empresa.id,
        usuarioId: completado.usuarioId,
        metodo: 'central',
        verificacion: { hashVerificado: hash, hashNuevo: null },
      });
      return { codigoEmpresa: empresa.codigoEmpresa, mfa };
    }
    await this.quitarBloqueo(empresa.codigoEmpresa, completado.correo, contexto.ip);
    return { codigoEmpresa: empresa.codigoEmpresa, mfa: null };
  }

  private async quitarBloqueo(codigoEmpresa: string, correo: string, ip: string): Promise<void> {
    try {
      await this.limitesCuentas.registrarExito({
        operacion: 'inicio_sesion',
        ip,
        empresa: codigoEmpresa,
        correo,
      });
    } catch {
      this.registro.warn('La contraseña cambió, pero no se pudo quitar el bloqueo de la cuenta.');
    }
  }
}
