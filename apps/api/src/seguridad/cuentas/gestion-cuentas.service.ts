import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  RUTA_ACTIVAR_CUENTA,
  RUTA_RESTABLECER_CONTRASENA,
  type ClaseUsuario,
  type RespuestaSolicitudEnviada,
  type UsuarioResumen,
} from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import {
  restriccionUnica,
  violaDireccionDeEmpresa,
  violaRestriccionUnica,
} from '../../comun/prisma/restriccion-unica';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { MENSAJE_SOLO_ADMINISTRACION } from '../administracion';
import { MENSAJES_USUARIO } from '../dto/mensajes-usuario';
import {
  EnlaceNoEmitido,
  EnlacesCuentaService,
  type EnlaceEmitido,
} from '../enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { esDestinatarioValido } from '../../comun/correo/correo-transaccional';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { MENSAJE_ROL_INEXISTENTE } from '../roles/roles.service';
import { aResumen, MENSAJE_TELEFONO_REPETIDO } from '../seguridad.service';
import type { Transaccion } from '../seguridad.repository';
import { CentralCuentasService, MENSAJE_ENLACES_NO_DISPONIBLES } from './central-cuentas.service';
import {
  CuentasRepository,
  PROPOSITOS_INVITACION_CUENTA,
  type CuentaGestionada,
  type DatosCuentaPendiente,
  type RolInvitable,
} from './cuentas.repository';
import {
  MENSAJE_CUENTA_ACTIVADA,
  MENSAJE_CUENTA_FUERA_DE_ALCANCE,
  MENSAJE_CUENTA_INACTIVA,
  MENSAJE_CUENTA_PENDIENTE,
  MENSAJE_EMPRESA_SIN_CODIGO,
  MENSAJE_INVITACION_SOLICITADA,
  MENSAJE_RESTABLECIMIENTO_INICIADO,
  MENSAJE_ROL_EMPLEADO_NO_COMUN,
  MENSAJE_ROL_NO_INVITABLE,
  MENSAJE_SIN_ROL_EMPLEADO,
} from './mensajes-cuentas';
import { TareasCuentasService } from './tareas-cuentas';

export type AlcanceGestion = 'empresa' | 'tienda';

export const MENSAJE_SIN_GESTION_CUENTAS = 'Tu cuenta no puede gestionar cuentas de empleados';

export interface DatosInvitacion {
  nombre: string;
  correo: string;
  telefono?: string;
  rolId?: number;
}

const PROPOSITO_INVITACION: PropositoEnlaceCuenta = 'invitacion_empleado';
const PROPOSITO_RESTABLECIMIENTO: PropositoEnlaceCuenta = 'restablecimiento_contrasena';
const CLASES_INVITABLES: readonly ClaseUsuario[] = ['dueno', 'empleado'];

interface Emision {
  enlace: EnlaceEmitido;
  codigoEmpresa: string;
}

function exigirActor(actor: UsuarioAutenticado, alcance: AlcanceGestion): void {
  if (alcance === 'empresa' && actor.clase !== 'dueno') {
    throw new ForbiddenException(MENSAJE_SOLO_ADMINISTRACION);
  }
  if (alcance === 'tienda' && actor.clase !== 'dueno' && actor.clase !== 'empleado') {
    throw new ForbiddenException(MENSAJE_SIN_GESTION_CUENTAS);
  }
}

export function enAlcance(cuenta: CuentaGestionada, alcance: AlcanceGestion): boolean {
  if (alcance === 'empresa') {
    return CLASES_INVITABLES.includes(cuenta.clase);
  }
  return cuenta.clase === 'empleado' && cuenta.rolId !== null && !cuenta.administrativo;
}

function correoDeInvitacion(valor: string): string {
  const correo = normalizarCorreoCuenta(valor);
  if (!esDestinatarioValido(correo)) {
    throw new BadRequestException(MENSAJES_USUARIO.correoFormato);
  }
  return correo;
}

function errorDeEmision(error: unknown): never {
  if (error instanceof EnlaceNoEmitido) {
    if (error.motivo === 'cuenta_activada') {
      throw new ConflictException(MENSAJE_CUENTA_ACTIVADA);
    }
    throw new BadRequestException(MENSAJES_USUARIO.correoFormato);
  }
  throw error;
}

async function sinCorreoOcupado<T>(operacion: Promise<T>): Promise<T | null> {
  try {
    return await operacion;
  } catch (error) {
    const restriccion = restriccionUnica(error);
    if (
      violaRestriccionUnica(restriccion, 'usuarios', 'correo') ||
      violaRestriccionUnica(restriccion, 'usuarios', 'correo_normalizado') ||
      violaDireccionDeEmpresa(restriccion)
    ) {
      return null;
    }
    throw error;
  }
}

@Injectable()
export class GestionCuentasService {
  constructor(
    private readonly repositorio: CuentasRepository,
    private readonly central: CentralCuentasService,
    private readonly enlaces: EnlacesCuentaService,
    private readonly envio: EnvioEnlacesService,
    private readonly limites: LimitesEnlacesService,
    private readonly tareas: TareasCuentasService,
  ) {}

  private ayudantes() {
    return {
      repositorio: this.repositorio,
      enlaces: this.enlaces,
      rolDeInvitacion: this.rolDeInvitacion.bind(this),
      codigo: this.codigo.bind(this),
      bloquear: this.bloquear.bind(this),
      bloquearPendiente: this.bloquearPendiente.bind(this),
      crear: this.crear.bind(this),
      reemitir: this.reemitir.bind(this),
      enviarInvitacion: this.enviarInvitacion.bind(this),
    };
  }

  private async exigirEnlaces(): Promise<void> {
    if (!this.central.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENLACES_NO_DISPONIBLES);
    }
    await this.envio.exigirSinPausa();
  }

  private async codigo(tx: Transaccion, empresaId: number): Promise<string> {
    const codigo = await this.repositorio.codigoDeEmpresa(tx, empresaId);
    if (!codigo) {
      throw new ConflictException(MENSAJE_EMPRESA_SIN_CODIGO);
    }
    return codigo;
  }

  private async rolDeInvitacion(
    tx: Transaccion,
    alcance: AlcanceGestion,
    rolId: number | undefined,
  ): Promise<RolInvitable> {
    if (alcance === 'tienda') {
      const rol = await this.repositorio.rolEmpleadoPredeterminado(tx);
      if (!rol) {
        throw new ConflictException(MENSAJE_SIN_ROL_EMPLEADO);
      }
      if (rol.administrativo) {
        throw new ConflictException(MENSAJE_ROL_EMPLEADO_NO_COMUN);
      }
      return rol;
    }
    const rol = rolId === undefined ? null : await this.repositorio.rolInvitable(tx, rolId);
    if (!rol) {
      throw new BadRequestException(MENSAJE_ROL_INEXISTENTE);
    }
    if (!CLASES_INVITABLES.includes(rol.clase)) {
      throw new BadRequestException(MENSAJE_ROL_NO_INVITABLE);
    }
    return rol;
  }

  private async bloquear(
    tx: Transaccion,
    id: number,
    alcance: AlcanceGestion,
  ): Promise<CuentaGestionada> {
    const cuenta = await this.repositorio.bloquearGestionada(tx, id);
    if (!cuenta || !enAlcance(cuenta, alcance)) {
      throw new NotFoundException(MENSAJE_CUENTA_FUERA_DE_ALCANCE);
    }
    return cuenta;
  }

  private async enviarInvitacion(emision: Emision | null): Promise<void> {
    if (!emision) {
      return;
    }
    await this.envio.enviar({
      proposito: PROPOSITO_INVITACION,
      destinatario: emision.enlace.correo,
      base: this.central.baseEnlace(RUTA_ACTIVAR_CUENTA, emision.codigoEmpresa),
      token: emision.enlace.token,
      venceEn: emision.enlace.venceEn,
    });
  }

  async invitar(
    datos: DatosInvitacion,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    exigirActor(actor, alcance);
    await this.exigirEnlaces();
    const empresaId = empresaExigida();
    const correo = correoDeInvitacion(datos.correo);
    const telefono = datos.telefono?.trim() || null;
    await this.limites.registrarEmision({
      proposito: PROPOSITO_INVITACION,
      ip,
      empresaId,
      correo,
    });
    const servicio = this.ayudantes();
    const { rol, codigoEmpresa } = await this.repositorio.enEmpresaActual(async function (tx) {
      const rol = await servicio.rolDeInvitacion(tx, alcance, datos.rolId);
      if (telefono && (await servicio.repositorio.telefonoOcupado(tx, telefono))) {
        throw new ConflictException(MENSAJE_TELEFONO_REPETIDO);
      }
      return { rol, codigoEmpresa: await servicio.codigo(tx, empresaId) };
    });
    const cuenta: DatosCuentaPendiente = {
      nombre: datos.nombre.trim(),
      correo,
      telefono,
      clase: rol.clase,
      rolId: rol.id,
    };
    this.tareas.lanzar('invitación solicitada', async function () {
      await servicio.enviarInvitacion(await servicio.crear(cuenta, empresaId, codigoEmpresa));
    });
    return { mensaje: MENSAJE_INVITACION_SOLICITADA };
  }

  private crear(
    cuenta: DatosCuentaPendiente,
    empresaId: number,
    codigoEmpresa: string,
  ): Promise<Emision | null> {
    const { repositorio, enlaces } = this;
    return sinCorreoOcupado(
      repositorio.enEmpresaActual(async function (tx) {
        if (await repositorio.correoOcupado(tx, cuenta.correo, null)) {
          return null;
        }
        const { id } = await repositorio.crearPendiente(tx, cuenta);
        const enlace = await enlaces.emitir(
          { empresaId, usuarioId: id, proposito: PROPOSITO_INVITACION },
          tx,
        );
        return { enlace, codigoEmpresa };
      }),
    );
  }

  async reenviar(
    id: number,
    correoNuevo: string | undefined,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    exigirActor(actor, alcance);
    await this.exigirEnlaces();
    const empresaId = empresaExigida();
    const servicio = this.ayudantes();
    const correo = correoNuevo === undefined ? null : correoDeInvitacion(correoNuevo);
    await this.limites.registrarEmision({
      proposito: PROPOSITO_INVITACION,
      ip,
      empresaId,
      correo: correo ?? `cuenta:${id}`,
    });
    if (correo) {
      await this.repositorio.enEmpresaActual(async function (tx) {
        await servicio.bloquearPendiente(tx, id, alcance);
        await servicio.codigo(tx, empresaId);
      });
      this.tareas.lanzar('reenvío de invitación solicitado', async function () {
        await servicio.enviarInvitacion(await servicio.reemitir(id, correo, alcance, empresaId));
      });
    } else {
      await this.enviarInvitacion(await this.reemitir(id, null, alcance, empresaId));
    }
    return { mensaje: MENSAJE_INVITACION_SOLICITADA };
  }

  private async bloquearPendiente(
    tx: Transaccion,
    id: number,
    alcance: AlcanceGestion,
  ): Promise<CuentaGestionada> {
    const cuenta = await this.bloquear(tx, id, alcance);
    if (cuenta.activadaEn) {
      throw new ConflictException(MENSAJE_CUENTA_ACTIVADA);
    }
    return cuenta;
  }

  private reemitir(
    id: number,
    correo: string | null,
    alcance: AlcanceGestion,
    empresaId: number,
  ): Promise<Emision | null> {
    const servicio = this.ayudantes();
    return sinCorreoOcupado(
      this.repositorio.enEmpresaActual(async function (tx) {
        const cuenta = await servicio.bloquearPendiente(tx, id, alcance);
        if (correo && (await servicio.repositorio.correoOcupado(tx, correo, cuenta.id))) {
          return null;
        }
        const codigoEmpresa = await servicio.codigo(tx, empresaId);
        await servicio.repositorio.invalidarPendientes(
          tx,
          empresaId,
          cuenta.id,
          PROPOSITOS_INVITACION_CUENTA,
        );
        await servicio.repositorio.reiniciarPendiente(tx, cuenta.id, correo);
        const enlace = await servicio.enlaces
          .emitir({ empresaId, usuarioId: cuenta.id, proposito: PROPOSITO_INVITACION }, tx)
          .catch(errorDeEmision);
        return { enlace, codigoEmpresa };
      }),
    );
  }

  async revocar(
    id: number,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    exigirActor(actor, alcance);
    const empresaId = empresaExigida();
    const servicio = this.ayudantes();
    const usuario = await this.repositorio.enEmpresaActual(async function (tx) {
      const cuenta = await servicio.bloquear(tx, id, alcance);
      if (cuenta.activadaEn) {
        throw new ConflictException(MENSAJE_CUENTA_ACTIVADA);
      }
      await servicio.repositorio.invalidarPendientes(
        tx,
        empresaId,
        cuenta.id,
        PROPOSITOS_INVITACION_CUENTA,
      );
      await servicio.repositorio.reiniciarPendiente(tx, cuenta.id, null);
      return servicio.repositorio.resumen(tx, cuenta.id);
    });
    return aResumen(usuario);
  }

  async restablecer(
    id: number,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    exigirActor(actor, alcance);
    await this.exigirEnlaces();
    const empresaId = empresaExigida();
    await this.limites.registrarEmision({
      proposito: PROPOSITO_RESTABLECIMIENTO,
      ip,
      empresaId,
      correo: `cuenta:${id}`,
    });
    const servicio = this.ayudantes();
    const emision = await this.repositorio.enEmpresaActual(async function (tx) {
      const cuenta = await servicio.bloquear(tx, id, alcance);
      if (!cuenta.activadaEn) {
        throw new ConflictException(MENSAJE_CUENTA_PENDIENTE);
      }
      if (!cuenta.activo) {
        throw new ConflictException(MENSAJE_CUENTA_INACTIVA);
      }
      const codigoEmpresa = await servicio.codigo(tx, empresaId);
      try {
        const enlace = await servicio.enlaces.emitir(
          { empresaId, usuarioId: cuenta.id, proposito: PROPOSITO_RESTABLECIMIENTO },
          tx,
        );
        return { enlace, codigoEmpresa };
      } catch (error) {
        if (error instanceof EnlaceNoEmitido) {
          return null;
        }
        throw error;
      }
    });
    if (emision) {
      await this.envio.enviar({
        proposito: PROPOSITO_RESTABLECIMIENTO,
        destinatario: emision.enlace.correo,
        base: this.central.baseEnlace(RUTA_RESTABLECER_CONTRASENA, emision.codigoEmpresa),
        token: emision.enlace.token,
        venceEn: emision.enlace.venceEn,
      });
    }
    return { mensaje: MENSAJE_RESTABLECIMIENTO_INICIADO };
  }
}
