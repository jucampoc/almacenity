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
  type EstadoSolicitudInvitacion,
  type PaginaSolicitudesInvitacion,
  type RespuestaSolicitudEnviada,
  type SolicitudInvitacionResumen,
  normalizarNombreUsuarioCuenta,
  type SolicitudCrearUsuarioConCredenciales,
} from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import {
  restriccionUnica,
  violaDireccionDeEmpresa,
  violaRestriccionUnica,
} from '../../comun/prisma/restriccion-unica';
import { limitePlan } from '../../comun/prisma/limite-plan';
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
import { normalizarCorreoCuenta, VIGENCIA_ENLACE_MS } from '../enlaces/vigencias-enlaces';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { enmascararCorreo } from '../correos-recuperacion/reglas-correos-recuperacion';
import { MENSAJE_ROL_INEXISTENTE } from '../roles/roles.service';
import { MENSAJE_TELEFONO_REPETIDO } from '../seguridad.service';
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
  MENSAJE_CUENTA_FUERA_DE_ALCANCE,
  MENSAJE_CUENTA_INACTIVA,
  MENSAJE_EMPRESA_SIN_CODIGO,
  MENSAJE_CORRECCION_SOLICITADA,
  MENSAJE_INVITACION_SOLICITADA,
  MENSAJE_REINTENTO_SOLICITADO,
  MENSAJE_RESTABLECIMIENTO_INICIADO,
  MENSAJE_ROL_EMPLEADO_NO_COMUN,
  MENSAJE_ROL_NO_INVITABLE,
  MENSAJE_SIN_ROL_EMPLEADO,
  MENSAJE_SOLICITUD_ANULADA,
} from './mensajes-cuentas';
import {
  SolicitudesInvitacionRepository,
  type FilaSolicitudInvitacion,
} from './solicitudes-invitacion.repository';
import { TareasCuentasService } from './tareas-cuentas';

export type AlcanceGestion = 'empresa' | 'tienda';

export const MENSAJE_SIN_GESTION_CUENTAS = 'Tu cuenta no puede gestionar cuentas de empleados';
export const MENSAJE_NOMBRE_USUARIO_INVALIDO =
  'Usa un nombre de usuario de 3 a 40 letras, números, puntos, guiones o guiones bajos';
export const MENSAJE_NOMBRE_USUARIO_OCUPADO = 'Ese nombre de usuario ya está en uso en la empresa';
export const MENSAJE_ROL_NO_EMPLEADO = 'Solo puedes crear cuentas con un rol de empleado';

export interface DatosInvitacion {
  nombre: string;
  correo: string;
  telefono?: string;
  rolId?: number;
}

const PROPOSITO_INVITACION: PropositoEnlaceCuenta = 'invitacion_empleado';
const PROPOSITO_RESTABLECIMIENTO: PropositoEnlaceCuenta = 'restablecimiento_contrasena';
const CLASES_INVITABLES: readonly ClaseUsuario[] = ['dueno', 'empleado'];

const OCUPADO = Symbol('correo ocupado');
const INTENTOS_EMISION = 2;
const TAMANO_PAGINA_SOLICITUDES = 20;

interface SolicitudPreparada {
  solicitudId: string;
  codigoEmpresa: string;
  cuenta: DatosCuentaPendiente;
}

function venceInvitacion(): Date {
  return new Date(Date.now() + VIGENCIA_ENLACE_MS.invitacion_empleado);
}

function estadoDe(fila: FilaSolicitudInvitacion, ahora: Date): EstadoSolicitudInvitacion {
  if (fila.anuladaEn) {
    return fila.corregida ? 'corregida' : 'anulada';
  }
  return fila.venceEn <= ahora ? 'vencida' : 'solicitada';
}

function resumenDeSolicitud(
  fila: FilaSolicitudInvitacion,
  ahora: Date,
): SolicitudInvitacionResumen {
  return {
    id: fila.id,
    nombre: fila.nombre,
    correo: fila.correoEnmascarado,
    rol:
      fila.rolId === null || fila.rolNombre === null || fila.rolClase === null
        ? null
        : { id: fila.rolId, nombre: fila.rolNombre, clase: fila.rolClase },
    solicitadaPor: fila.solicitadaPor,
    solicitadaEn: fila.solicitadaEn.toISOString(),
    venceEn: fila.venceEn.toISOString(),
    reintentos: fila.reintentos,
    estado: estadoDe(fila, ahora),
  };
}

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

async function sinCorreoOcupado<T>(operacion: Promise<T>): Promise<T | typeof OCUPADO> {
  try {
    return await operacion;
  } catch (error) {
    const restriccion = restriccionUnica(error);
    if (
      violaRestriccionUnica(restriccion, 'usuarios', 'correo') ||
      violaRestriccionUnica(restriccion, 'usuarios', 'correo_normalizado') ||
      violaDireccionDeEmpresa(restriccion)
    ) {
      return OCUPADO;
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
    private readonly solicitudes: SolicitudesInvitacionRepository,
  ) {}

  private ayudantes() {
    return {
      repositorio: this.repositorio,
      enlaces: this.enlaces,
      rolDeInvitacion: this.rolDeInvitacion.bind(this),
      codigo: this.codigo.bind(this),
      bloquear: this.bloquear.bind(this),
      registrarSolicitud: this.registrarSolicitud.bind(this),
    };
  }

  private async exigirEnlaces(): Promise<void> {
    if (!this.central.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENLACES_NO_DISPONIBLES);
    }
    await this.envio.exigirSinPausa();
  }

  async crearConCredenciales(
    datos: SolicitudCrearUsuarioConCredenciales,
    actor: UsuarioAutenticado,
  ): Promise<RespuestaSolicitudEnviada> {
    exigirActor(actor, 'empresa');
    const empresaId = empresaExigida();
    const nombreUsuario = normalizarNombreUsuarioCuenta(datos.nombreUsuario);
    if (!nombreUsuario) {
      throw new BadRequestException(MENSAJE_NOMBRE_USUARIO_INVALIDO);
    }
    const correo = datos.correo ? correoDeInvitacion(datos.correo) : null;
    const contrasenaHash = await hashearContrasenaCuenta(datos.contrasena);
    const { repositorio } = this;
    try {
      await repositorio.enEmpresaActual(async function (tx) {
        const rol = await repositorio.rolInvitable(tx, datos.rolId);
        if (!rol) {
          throw new BadRequestException(MENSAJE_ROL_INEXISTENTE);
        }
        if (rol.clase !== 'empleado') {
          throw new BadRequestException(MENSAJE_ROL_NO_EMPLEADO);
        }
        if (await repositorio.limiteDeUsuariosAlcanzado(tx)) {
          throw limitePlan('usuarios');
        }
        await repositorio.crearConCredenciales(tx, {
          empresaId,
          nombre: datos.nombre,
          nombreUsuario,
          contrasenaHash,
          correo,
          telefono: datos.telefono?.trim() || null,
          rolId: rol.id,
          clase: rol.clase,
        });
      });
    } catch (error) {
      const restriccion = restriccionUnica(error);
      if (violaRestriccionUnica(restriccion, 'usuarios', 'nombre_usuario')) {
        throw new ConflictException(MENSAJE_NOMBRE_USUARIO_OCUPADO);
      }
      if (violaRestriccionUnica(restriccion, 'usuarios', 'correo')) {
        throw new ConflictException('Ese correo ya está en uso en la empresa');
      }
      if (violaRestriccionUnica(restriccion, 'usuarios', 'telefono')) {
        throw new ConflictException(MENSAJE_TELEFONO_REPETIDO);
      }
      throw error;
    }
    return { mensaje: 'La cuenta del empleado quedó creada con sus credenciales.' };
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
    if (!cuenta || !cuenta.activadaEn || !enAlcance(cuenta, alcance)) {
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
    await this.limites.registrarEmision({
      proposito: PROPOSITO_INVITACION,
      ip,
      empresaId,
      correo,
    });
    const servicio = this.ayudantes();
    const preparada = await this.repositorio.enEmpresaActual(async function (tx) {
      return servicio.registrarSolicitud(tx, datos, correo, alcance, actor, empresaId);
    });
    this.lanzarEmision(preparada, alcance, empresaId, null);
    return { mensaje: MENSAJE_INVITACION_SOLICITADA };
  }

  async listarSolicitudes(
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
    pagina: number,
  ): Promise<PaginaSolicitudesInvitacion> {
    exigirActor(actor, alcance);
    const { solicitudes } = this;
    const ahora = new Date();
    const resultado = await this.repositorio.enEmpresaActual(function (tx) {
      return solicitudes.listar(
        tx,
        alcance,
        (pagina - 1) * TAMANO_PAGINA_SOLICITUDES,
        TAMANO_PAGINA_SOLICITUDES,
      );
    });
    return {
      solicitudes: resultado.filas.map(function (fila) {
        return resumenDeSolicitud(fila, ahora);
      }),
      total: resultado.total,
      pagina,
      tamano: TAMANO_PAGINA_SOLICITUDES,
    };
  }

  async reintentar(
    id: string,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    exigirActor(actor, alcance);
    await this.exigirEnlaces();
    const empresaId = empresaExigida();
    await this.limites.registrarEmision({
      proposito: PROPOSITO_INVITACION,
      ip,
      empresaId,
      correo: `solicitud:${id}`,
    });
    const { repositorio, solicitudes } = this;
    const codigo = this.codigo.bind(this);
    const vigente = await repositorio.enEmpresaActual(async function (tx) {
      const solicitud = await solicitudes.bloquear(tx, id, alcance);
      if (!solicitud || solicitud.anulada) {
        return null;
      }
      await solicitudes.reintentar(tx, id, venceInvitacion());
      return { codigoEmpresa: await codigo(tx, empresaId) };
    });
    if (vigente) {
      const reemitir = this.reemitir.bind(this);
      const enviar = this.enviarInvitacion.bind(this);
      this.tareas.lanzar('reintento de invitación solicitado', async function () {
        await enviar(await reemitir(id, alcance, empresaId, vigente.codigoEmpresa));
      });
    }
    return { mensaje: MENSAJE_REINTENTO_SOLICITADO };
  }

  async anular(
    id: string,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
  ): Promise<RespuestaSolicitudEnviada> {
    exigirActor(actor, alcance);
    const { repositorio, solicitudes } = this;
    const anterior = await repositorio.enEmpresaActual(async function (tx) {
      const solicitud = await solicitudes.bloquear(tx, id, alcance);
      if (!solicitud || solicitud.anulada) {
        return null;
      }
      await solicitudes.anular(tx, id, actor.sub, false);
      return solicitud.usuarioId;
    });
    this.lanzarLiberacion(anterior, alcance);
    return { mensaje: MENSAJE_SOLICITUD_ANULADA };
  }

  async corregir(
    id: string,
    datos: DatosInvitacion,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
    ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    exigirActor(actor, alcance);
    await this.exigirEnlaces();
    const empresaId = empresaExigida();
    const correo = correoDeInvitacion(datos.correo);
    await this.limites.registrarEmision({
      proposito: PROPOSITO_INVITACION,
      ip,
      empresaId,
      correo,
    });
    const servicio = this.ayudantes();
    const { solicitudes } = this;
    const resultado = await this.repositorio.enEmpresaActual(async function (tx) {
      const solicitud = await solicitudes.bloquear(tx, id, alcance);
      if (!solicitud || solicitud.anulada) {
        return null;
      }
      const preparada = await servicio.registrarSolicitud(
        tx,
        datos,
        correo,
        alcance,
        actor,
        empresaId,
      );
      await solicitudes.anular(tx, id, actor.sub, true);
      return { preparada, anterior: solicitud.usuarioId };
    });
    if (resultado) {
      this.lanzarEmision(resultado.preparada, alcance, empresaId, resultado.anterior);
    }
    return { mensaje: MENSAJE_CORRECCION_SOLICITADA };
  }

  private async registrarSolicitud(
    tx: Transaccion,
    datos: DatosInvitacion,
    correo: string,
    alcance: AlcanceGestion,
    actor: UsuarioAutenticado,
    empresaId: number,
  ): Promise<SolicitudPreparada> {
    if (await this.repositorio.limiteDeUsuariosAlcanzado(tx)) {
      throw limitePlan('usuarios');
    }
    const telefono = datos.telefono?.trim() || null;
    const rol = await this.rolDeInvitacion(tx, alcance, datos.rolId);
    if (telefono && (await this.repositorio.telefonoOcupado(tx, telefono))) {
      throw new ConflictException(MENSAJE_TELEFONO_REPETIDO);
    }
    const codigoEmpresa = await this.codigo(tx, empresaId);
    const nombre = datos.nombre.trim();
    const solicitudId = await this.solicitudes.crear(tx, {
      alcance,
      nombre,
      correoEnmascarado: enmascararCorreo(correo),
      rolId: rol.id,
      solicitadaPor: actor.sub,
      venceEn: venceInvitacion(),
    });
    return {
      solicitudId,
      codigoEmpresa,
      cuenta: { nombre, correo, telefono, clase: rol.clase, rolId: rol.id },
    };
  }

  private lanzarEmision(
    preparada: SolicitudPreparada,
    alcance: AlcanceGestion,
    empresaId: number,
    anterior: number | null,
  ): void {
    const liberar = this.liberar.bind(this);
    const emitir = this.emitirInvitacion.bind(this);
    const enviar = this.enviarInvitacion.bind(this);
    this.tareas.lanzar('invitación solicitada', async function () {
      if (anterior !== null) {
        await liberar(anterior, alcance);
      }
      await enviar(await emitir(preparada, alcance, empresaId));
    });
  }

  private lanzarLiberacion(usuarioId: number | null, alcance: AlcanceGestion): void {
    if (usuarioId === null) {
      return;
    }
    const liberar = this.liberar.bind(this);
    this.tareas.lanzar('anulación de invitación solicitada', function () {
      return liberar(usuarioId, alcance);
    });
  }

  private async operable(
    tx: Transaccion,
    cuenta: CuentaGestionada | null,
    alcance: AlcanceGestion,
  ): Promise<boolean> {
    if (!cuenta || cuenta.activadaEn) {
      return false;
    }
    if (alcance === 'empresa') {
      return CLASES_INVITABLES.includes(cuenta.clase);
    }
    if (!enAlcance(cuenta, alcance)) {
      return false;
    }
    const rol = await this.repositorio.rolEmpleadoPredeterminado(tx);
    if (!rol || rol.id !== cuenta.rolId) {
      return false;
    }
    const enlazada = await this.solicitudes.enlazada(tx, cuenta.id);
    return enlazada === null || enlazada.alcance === 'tienda';
  }

  private async liberar(usuarioId: number, alcance: AlcanceGestion): Promise<void> {
    const { repositorio, solicitudes } = this;
    const operable = this.operable.bind(this);
    await repositorio.enEmpresaActual(async function (tx) {
      const cuenta = await repositorio.bloquearGestionada(tx, usuarioId);
      if ((await solicitudes.enlazada(tx, usuarioId)) !== null) {
        return;
      }
      if (!(await operable(tx, cuenta, alcance))) {
        return;
      }
      await repositorio.invalidarPendientes(
        tx,
        empresaExigida(),
        usuarioId,
        PROPOSITOS_INVITACION_CUENTA,
      );
      await repositorio.reiniciarPendiente(tx, usuarioId);
    });
  }

  private async reemitir(
    id: string,
    alcance: AlcanceGestion,
    empresaId: number,
    codigoEmpresa: string,
  ): Promise<Emision | null> {
    const { repositorio, solicitudes, enlaces } = this;
    const operable = this.operable.bind(this);
    return repositorio.enEmpresaActual(async function (tx) {
      const previa = await solicitudes.consultar(tx, id);
      if (!previa || previa.anulada || previa.usuarioId === null) {
        return null;
      }
      const cuenta = await repositorio.bloquearGestionada(tx, previa.usuarioId);
      const solicitud = await solicitudes.bloquear(tx, id, alcance);
      if (
        !solicitud ||
        solicitud.anulada ||
        solicitud.usuarioId !== previa.usuarioId ||
        !(await operable(tx, cuenta, alcance))
      ) {
        return null;
      }
      await repositorio.invalidarPendientes(
        tx,
        empresaId,
        previa.usuarioId,
        PROPOSITOS_INVITACION_CUENTA,
      );
      await repositorio.reiniciarPendiente(tx, previa.usuarioId);
      const enlace = await enlaces.emitir(
        { empresaId, usuarioId: previa.usuarioId, proposito: PROPOSITO_INVITACION },
        tx,
      );
      return { enlace, codigoEmpresa };
    });
  }

  private async emitirInvitacion(
    preparada: SolicitudPreparada,
    alcance: AlcanceGestion,
    empresaId: number,
  ): Promise<Emision | null> {
    for (let intento = 0; intento < INTENTOS_EMISION; intento += 1) {
      const emision = await sinCorreoOcupado(this.intentarEmision(preparada, alcance, empresaId));
      if (emision !== OCUPADO) {
        return emision;
      }
    }
    return null;
  }

  private intentarEmision(
    preparada: SolicitudPreparada,
    alcance: AlcanceGestion,
    empresaId: number,
  ): Promise<Emision | null> {
    const { repositorio, enlaces, solicitudes } = this;
    const operable = this.operable.bind(this);
    const { cuenta, solicitudId, codigoEmpresa } = preparada;
    return repositorio.enEmpresaActual(async function (tx) {
      const solicitud = await solicitudes.bloquear(tx, solicitudId, null);
      if (!solicitud || solicitud.anulada) {
        return null;
      }
      const pendienteId = await repositorio.pendientePorCorreo(tx, cuenta.correo);
      let usuarioId: number;
      if (pendienteId !== null) {
        const pendiente = await repositorio.bloquearGestionada(tx, pendienteId);
        if (!(await operable(tx, pendiente, alcance))) {
          return null;
        }
        await repositorio.invalidarPendientes(
          tx,
          empresaId,
          pendienteId,
          PROPOSITOS_INVITACION_CUENTA,
        );
        await repositorio.renovarPendiente(tx, pendienteId, cuenta);
        usuarioId = pendienteId;
      } else if (await repositorio.correoOcupado(tx, cuenta.correo, null)) {
        return null;
      } else {
        usuarioId = (await repositorio.crearPendiente(tx, cuenta)).id;
      }
      await solicitudes.enlazar(tx, solicitudId, usuarioId);
      const enlace = await enlaces.emitir(
        { empresaId, usuarioId, proposito: PROPOSITO_INVITACION },
        tx,
      );
      return { enlace, codigoEmpresa };
    });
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
