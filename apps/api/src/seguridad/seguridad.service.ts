import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  hashearContrasenaCuenta,
  verificarContrasenaCuenta,
} from './contrasenas/contrasena-cuenta';
import {
  calcularPermisosDeRol,
  type CargaTokenConMfa,
  type FiltroUsuarios,
  type PerfilPropio,
  type RespuestaInicioSesion,
  type SolicitudActualizarPerfil,
  type SolicitudActualizarUsuario,
  type SolicitudCambiarContrasena,
  type SolicitudInicioSesion,
  type UsuarioResumen,
} from '@almacenity/tipos';
import { requiereMfa } from '@almacenity/tipos';
import type { ResultadoInicioSesion } from '@almacenity/tipos';
import { ClaseUsuario, type Usuario } from '../generated/prisma/client';
import { MENSAJE_SESION_INVALIDA } from '../comun/mensajes';
import {
  excepcionEmpresaSuspendida,
  puedeEntrarConEmpresaSuspendida,
} from '../comun/suspension/empresa-suspendida';
import {
  conRechazoRegistrado,
  TelefonoClienteNoDisponibleException,
  type RechazoTelefono,
} from '../comun/clientes/telefono-cliente';
import { violaLlaveForanea } from '../comun/prisma/llave-foranea';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { MENSAJE_ROL_INEXISTENTE } from './roles/roles.service';
import { exigirAdministracionDeEmpresa, MENSAJE_ROL_DE_DESARROLLADOR } from './administracion';
import { IngresosMfaService } from './mfa/ingresos-mfa.service';
import {
  SeguridadRepository,
  type Transaccion,
  type UsuarioConRol,
  type UsuarioParaCambio,
} from './seguridad.repository';

const HASH_SIMULADO = '$2b$10$mEAl1vy8yY9Yzadfaq944.kFrkIovhk/qCgDQTskVB722i/UCG.Ai';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
export const MENSAJE_SOLO_DESARROLLADOR =
  'Solo un desarrollador puede crear o modificar usuarios desarrolladores';
export const MENSAJE_ULTIMO_DESARROLLADOR = 'Debe quedar al menos un desarrollador activo';

const MAXIMO_ID_TOKEN = 2147483647;

const VERSION_INICIAL = 1;

export interface SesionDelToken {
  sub: number;
  empresaId: number;
  mfa: boolean;
  vc: number | null;
}

function esIdValido(valor: unknown): valor is number {
  return (
    typeof valor === 'number' && Number.isInteger(valor) && valor > 0 && valor <= MAXIMO_ID_TOKEN
  );
}

export function sesionDeLaCarga(carga: unknown): SesionDelToken | null {
  if (typeof carga !== 'object' || carga === null) {
    return null;
  }
  const { sub, empresaId, mfa, vc } = carga as Record<string, unknown>;
  if (!esIdValido(sub) || !esIdValido(empresaId)) {
    return null;
  }
  return {
    sub,
    empresaId,
    mfa: mfa === true,
    vc: typeof vc === 'number' && Number.isInteger(vc) ? vc : null,
  };
}

interface RolResuelto {
  clase: ClaseUsuario;
  rolId: number;
}

async function resolverRol(
  repositorio: SeguridadRepository,
  tx: Transaccion,
  rolId: number | undefined,
): Promise<RolResuelto | null> {
  if (rolId === undefined) {
    return null;
  }
  const destino = await repositorio.buscarRolParaAsignar(tx, rolId);
  if (!destino) {
    throw new BadRequestException(MENSAJE_ROL_INEXISTENTE);
  }
  return { clase: destino.clase, rolId: destino.id };
}

function exigirDesarrolladorSiAplica(actor: UsuarioAutenticado, clase: ClaseUsuario): void {
  if (actor.clase !== ClaseUsuario.desarrollador && clase === ClaseUsuario.desarrollador) {
    throw new ForbiddenException(MENSAJE_SOLO_DESARROLLADOR);
  }
}
const MENSAJE_USUARIO_INEXISTENTE = 'El usuario no existe';

function validarActualizacion(
  usuario: UsuarioParaCambio,
  destino: RolResuelto | null,
  solicitud: SolicitudActualizarUsuario,
  actor: UsuarioAutenticado,
): void {
  exigirDesarrolladorSiAplica(actor, usuario.clase);
  const cambiaClase = destino !== null && destino.clase !== usuario.clase;
  if (usuario.id === actor.sub && solicitud.activo === false) {
    throw new BadRequestException('No puedes desactivar tu propio usuario');
  }
  if (usuario.id === actor.sub && usuario.clase === ClaseUsuario.dueno && cambiaClase) {
    throw new BadRequestException('No puedes quitarte el rol de Administrador de la empresa');
  }
  if (cambiaClase && usuario.clase === ClaseUsuario.cliente) {
    throw new BadRequestException(
      'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
    );
  }
  if (cambiaClase && destino.clase === ClaseUsuario.cliente) {
    throw new BadRequestException(
      'Un empleado no puede convertirse en cliente. Crea un usuario nuevo.',
    );
  }
}

async function verificarUltimosActivos(
  repositorio: SeguridadRepository,
  tx: Transaccion,
  usuario: UsuarioParaCambio,
  destino: RolResuelto | null,
  solicitud: SolicitudActualizarUsuario,
  empresaId: number | null,
): Promise<void> {
  if (!usuario.activo) {
    return;
  }
  const sale = solicitud.activo === false || (destino !== null && destino.clase !== usuario.clase);
  if (!sale) {
    return;
  }
  if (
    usuario.clase === ClaseUsuario.dueno &&
    empresaId !== null &&
    (await repositorio.contarDuenosActivos(empresaId, tx)) <= 1
  ) {
    throw new BadRequestException('Debe quedar al menos un Administrador de la empresa activo');
  }
  if (
    usuario.clase === ClaseUsuario.desarrollador &&
    (await repositorio.contarDesarrolladoresActivos(tx)) <= 1
  ) {
    throw new BadRequestException(MENSAJE_ULTIMO_DESARROLLADOR);
  }
}

export const MENSAJE_TELEFONO_REPETIDO = 'El teléfono ya está registrado';
export const MENSAJE_CONTRASENA_ACTUAL_INCORRECTA = 'La contraseña actual no es correcta';

export function digitosDe(telefono: string): string {
  return telefono.replace(/\D/g, '');
}

async function convertirConflicto<T>(
  operacion: Promise<T>,
  mensajeTelefono = MENSAJE_TELEFONO_REPETIDO,
): Promise<T> {
  try {
    return await operacion;
  } catch (error) {
    const restriccion = restriccionUnica(error);
    if (violaRestriccionUnica(restriccion, 'usuarios', 'telefono')) {
      throw new ConflictException(mensajeTelefono);
    }
    throw error;
  }
}

async function convertirRolEliminado<T>(operacion: Promise<T>): Promise<T> {
  try {
    return await operacion;
  } catch (error) {
    if (violaLlaveForanea(error)) {
      throw new BadRequestException(MENSAJE_ROL_INEXISTENTE);
    }
    throw error;
  }
}

export function aResumen(usuario: UsuarioConRol): UsuarioResumen {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    telefono: usuario.telefono,
    correo: usuario.correo,
    clase: usuario.clase,
    rolAsignado: usuario.rolAsignado,
    activo: usuario.activo,
    correoVerificado: usuario.correoVerificadoEn !== null,
    creadoEn: usuario.creadoEn.toISOString(),
  };
}

@Injectable()
export class SeguridadService {
  constructor(
    private readonly repositorio: SeguridadRepository,
    private readonly jwt: JwtService,
    private readonly ingresosMfa: IngresosMfaService,
  ) {}

  async iniciarSesion(
    solicitud: SolicitudInicioSesion,
    empresaId: number,
    empresaSuspendida = false,
  ): Promise<ResultadoInicioSesion> {
    const usuario = await this.repositorio.buscarUsuarioPorTelefonoEnEmpresaPublica(
      empresaId,
      solicitud.telefono,
    );
    const { valida: contrasenaValida } = await verificarContrasenaCuenta(
      solicitud.contrasena,
      usuario?.contrasenaHash ?? HASH_SIMULADO,
    );
    if (!usuario || !usuario.activo || !contrasenaValida) {
      throw new UnauthorizedException(MENSAJE_CREDENCIALES_INVALIDAS);
    }
    if (empresaSuspendida && !puedeEntrarConEmpresaSuspendida(usuario.clase)) {
      throw excepcionEmpresaSuspendida();
    }
    const vigente = await this.obtenerUsuarioVigente(usuario.id, empresaId);
    if (!vigente) {
      throw new UnauthorizedException(MENSAJE_CREDENCIALES_INVALIDAS);
    }
    if (requiereMfa(vigente.clase, vigente.permisos)) {
      const ingreso = await this.ingresosMfa.crear({
        empresaId,
        usuarioId: usuario.id,
        metodo: 'heredado',
      });
      if (!ingreso) {
        throw new UnauthorizedException(MENSAJE_CREDENCIALES_INVALIDAS);
      }
      return { mfa: ingreso };
    }
    return this.emitirSesion(usuario);
  }

  private guardarRechazo(empresaId: number): (rechazo: RechazoTelefono) => Promise<void> {
    const repositorio = this.repositorio;
    return function (rechazo) {
      return repositorio.registrarRechazoTelefono(empresaId, rechazo);
    };
  }

  private async emitirSesion(usuario: Usuario): Promise<RespuestaInicioSesion> {
    const carga: CargaTokenConMfa = {
      sub: usuario.id,
      nombre: usuario.nombre,
      empresaId: usuario.empresaId,
      vc: usuario.versionCredencial,
    };
    const tokenAcceso = await this.jwt.signAsync(carga);
    return {
      tokenAcceso,
      usuario: { id: usuario.id, nombre: usuario.nombre, clase: usuario.clase },
    };
  }

  async obtenerUsuarioVigente(id: number, empresaId: number): Promise<UsuarioAutenticado | null> {
    const usuario = await this.repositorio.buscarUsuarioVigente(id, empresaId);
    return usuario
      ? {
          sub: usuario.id,
          nombre: usuario.nombre,
          empresaId: usuario.empresaId,
          clase: usuario.clase,
          rolAsignado:
            usuario.rolId !== null && usuario.rolNombre !== null
              ? { id: usuario.rolId, nombre: usuario.rolNombre, clase: usuario.clase }
              : null,
          permisos: calcularPermisosDeRol(usuario.clase, usuario.permisos),
          empresaSuspendida: usuario.empresaSuspendida,
          versionCredencial: usuario.versionCredencial,
          versionMinimaToken: usuario.versionMinimaToken,
        }
      : null;
  }

  async validarSesion(token: string): Promise<UsuarioAutenticado | null> {
    let carga: unknown;
    try {
      carga = await this.jwt.verifyAsync<object>(token);
    } catch {
      return null;
    }
    const sesion = sesionDeLaCarga(carga);
    if (sesion === null) {
      return null;
    }
    const vigente = await this.obtenerUsuarioVigente(sesion.sub, sesion.empresaId);
    if (!vigente || vigente.empresaId !== sesion.empresaId) {
      return null;
    }
    if ((sesion.vc ?? VERSION_INICIAL) < (vigente.versionMinimaToken ?? VERSION_INICIAL)) {
      return null;
    }
    if (
      requiereMfa(vigente.clase, vigente.permisos) &&
      (!sesion.mfa || sesion.vc !== vigente.versionCredencial)
    ) {
      return null;
    }
    return vigente;
  }

  async obtenerPerfil(id: number, empresaId: number): Promise<PerfilPropio> {
    const vigente = await this.obtenerUsuarioVigente(id, empresaId);
    const usuario = vigente ? await this.repositorio.buscarUsuarioPorId(id) : null;
    if (!vigente || !usuario) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return {
      id: vigente.sub,
      nombre: vigente.nombre,
      permisos: vigente.permisos,
      telefono: usuario.telefono,
      correo: usuario.correo,
      correoVerificado: usuario.correoVerificadoEn !== null,
      clase: vigente.clase,
      rolAsignado: vigente.rolAsignado,
      empresaSuspendida: vigente.empresaSuspendida ?? false,
    };
  }

  async actualizarPerfil(
    id: number,
    empresaId: number,
    solicitud: SolicitudActualizarPerfil,
  ): Promise<PerfilPropio> {
    const telefono = solicitud.telefono;
    const repositorio = this.repositorio;
    const actualizar = function () {
      return repositorio.enTransaccion(async function (tx) {
        const usuario = await repositorio.bloquearUsuarioActivo(tx, id);
        if (!usuario) {
          throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
        }
        const cambiaTelefono = telefono !== undefined && telefono !== usuario.telefono;
        if (cambiaTelefono) {
          const otro = await repositorio.buscarUsuarioPorTelefono(telefono, tx);
          const esCliente = usuario.clase === ClaseUsuario.cliente;
          const digitos = digitosDe(telefono);
          if (otro && otro.id !== id && otro.activadaEn !== null) {
            throw esCliente
              ? new TelefonoClienteNoDisponibleException(digitos, null)
              : new ConflictException(MENSAJE_TELEFONO_REPETIDO);
          }
          if (esCliente) {
            const ocupado = await repositorio.bloquearPerfilPorTelefono(tx, empresaId, digitos, id);
            if (ocupado !== null) {
              throw new TelefonoClienteNoDisponibleException(digitos, ocupado);
            }
          }
          await repositorio.liberarTelefonoDePendientes(tx, empresaId, telefono);
        }
        await repositorio.actualizarUsuario(id, { telefono }, tx);
        if (cambiaTelefono) {
          await repositorio.actualizarTelefonoCliente(tx, id, telefono);
        }
      });
    };
    await convertirConflicto(
      conRechazoRegistrado('edicion', id, this.guardarRechazo(empresaId), actualizar),
    );
    return this.obtenerPerfil(id, empresaId);
  }

  async cambiarContrasena(id: number, solicitud: SolicitudCambiarContrasena): Promise<void> {
    const usuario = await this.repositorio.buscarUsuarioPorId(id);
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    if (
      !(await verificarContrasenaCuenta(solicitud.contrasenaActual, usuario.contrasenaHash)).valida
    ) {
      throw new BadRequestException(MENSAJE_CONTRASENA_ACTUAL_INCORRECTA);
    }
    await this.repositorio.actualizarContrasena(
      id,
      await hashearContrasenaCuenta(solicitud.contrasenaNueva),
    );
  }

  async listarUsuarios(filtro: FiltroUsuarios): Promise<UsuarioResumen[]> {
    const usuarios = await this.repositorio.listarUsuarios(filtro);
    return usuarios.map(aResumen);
  }

  async obtenerUsuario(id: number): Promise<UsuarioResumen> {
    return aResumen(await this.obtenerUsuarioExistente(id));
  }

  async actualizarUsuario(
    id: number,
    solicitud: SolicitudActualizarUsuario,
    actual: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    const asignaRol = solicitud.rolId !== undefined;
    if (asignaRol) {
      exigirAdministracionDeEmpresa(actual);
    }
    const afectaRolesActivos = asignaRol || solicitud.activo !== undefined;
    const repositorio = this.repositorio;
    const actualizado = await convertirConflicto(
      convertirRolEliminado(
        repositorio.enTransaccion(async function (tx) {
          const empresaId = afectaRolesActivos
            ? await repositorio.buscarEmpresaDeUsuario(tx, id)
            : null;
          if (empresaId !== null) {
            await repositorio.bloquearDuenosActivos(tx, empresaId);
          }
          const usuario = await repositorio.bloquearUsuarioParaCambio(tx, id);
          if (!usuario) {
            throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
          }
          if (asignaRol && usuario.clase === ClaseUsuario.desarrollador) {
            throw new ForbiddenException(MENSAJE_ROL_DE_DESARROLLADOR);
          }
          if (afectaRolesActivos && usuario.clase === ClaseUsuario.desarrollador) {
            await repositorio.bloquearDesarrolladoresActivos(tx);
          }
          exigirDesarrolladorSiAplica(actual, usuario.clase);
          const destino = await resolverRol(repositorio, tx, solicitud.rolId);
          validarActualizacion(usuario, destino, solicitud, actual);
          await verificarUltimosActivos(repositorio, tx, usuario, destino, solicitud, empresaId);
          return repositorio.actualizarUsuario(
            id,
            {
              nombre: solicitud.nombre,
              activo: solicitud.activo,
              ...(destino ?? {}),
            },
            tx,
          );
        }),
      ),
    );
    return aResumen(actualizado);
  }

  private async obtenerUsuarioExistente(id: number): Promise<UsuarioConRol> {
    const usuario = await this.repositorio.buscarUsuarioPorId(id);
    if (!usuario || usuario.activadaEn === null) {
      throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
    }
    return usuario;
  }
}
