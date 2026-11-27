import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import {
  calcularPermisosEfectivos,
  type CargaToken,
  type FiltroUsuarios,
  type PerfilPropio,
  type RespuestaInicioSesion,
  type SolicitudActualizarPerfil,
  type SolicitudActualizarUsuario,
  type SolicitudCambiarContrasena,
  type SolicitudCrearUsuario,
  type SolicitudInicioSesion,
  type SolicitudRegistroCliente,
  type SolicitudRestablecerContrasena,
  type UsuarioResumen,
} from '@almacenity/tipos';
import { MENSAJE_TELEFONO_CON_CUENTA } from '@almacenity/tipos';
import { Rol, type Usuario } from '../generated/prisma/client';
import { EMPRESA_INICIAL_ID } from '../comun/contexto/contexto-peticion';
import { MENSAJE_SESION_INVALIDA } from '../comun/mensajes';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { PermisosService } from './permisos/permisos.service';
import { SeguridadRepository, type Transaccion } from './seguridad.repository';

const HASH_SIMULADO = '$2b$10$mEAl1vy8yY9Yzadfaq944.kFrkIovhk/qCgDQTskVB722i/UCG.Ai';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
const COSTO_HASH = 10;
export const MENSAJE_SOLO_DESARROLLADOR =
  'Solo un desarrollador puede crear o modificar usuarios desarrolladores';
export const MENSAJE_ULTIMO_DESARROLLADOR = 'Debe quedar al menos un desarrollador activo';
export const MENSAJE_DESARROLLADOR_PLATAFORMA =
  'El rol desarrollador se asigna y se retira desde la plataforma, no desde una empresa';

const MOTIVO_REGISTRO_PUBLICO = 'ruta-publica-hasta-fase-13';

type CargaRecibida = Omit<CargaToken, 'empresaId'> & { empresaId?: unknown };

export function empresaDeLaCarga(carga: CargaRecibida): number | null {
  if (carga.empresaId === undefined) {
    return EMPRESA_INICIAL_ID;
  }
  return typeof carga.empresaId === 'number' &&
    Number.isInteger(carga.empresaId) &&
    carga.empresaId > 0
    ? carga.empresaId
    : null;
}

function rechazarClaseDesarrollador(rolActual: Rol | null, rolNuevo: Rol | undefined): void {
  const cambia = rolNuevo !== undefined && rolNuevo !== rolActual;
  if (cambia && (rolActual === Rol.desarrollador || rolNuevo === Rol.desarrollador)) {
    throw new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA);
  }
}

function exigirDesarrolladorSiAplica(actor: CargaToken, ...roles: Rol[]): void {
  if (actor.rol !== Rol.desarrollador && roles.includes(Rol.desarrollador)) {
    throw new ForbiddenException(MENSAJE_SOLO_DESARROLLADOR);
  }
}
const MENSAJE_USUARIO_INEXISTENTE = 'El usuario no existe';

interface EstadoUsuarioBloqueado {
  id: number;
  rol: Rol;
  activo: boolean;
}

function validarActualizacion(
  usuario: EstadoUsuarioBloqueado,
  solicitud: SolicitudActualizarUsuario,
  actor: CargaToken,
): void {
  exigirDesarrolladorSiAplica(actor, usuario.rol, ...(solicitud.rol ? [solicitud.rol] : []));
  rechazarClaseDesarrollador(usuario.rol, solicitud.rol);
  const cambiaRol = solicitud.rol !== undefined && solicitud.rol !== usuario.rol;
  if (usuario.id === actor.sub && solicitud.activo === false) {
    throw new BadRequestException('No puedes desactivar tu propio usuario');
  }
  if (usuario.id === actor.sub && usuario.rol === Rol.dueno && cambiaRol) {
    throw new BadRequestException('No puedes quitarte el rol de dueño');
  }
  if (usuario.id === actor.sub && usuario.rol === Rol.desarrollador && cambiaRol) {
    throw new BadRequestException('No puedes quitarte el rol de desarrollador');
  }
  if (cambiaRol && usuario.rol === Rol.cliente) {
    throw new BadRequestException(
      'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
    );
  }
  if (cambiaRol && solicitud.rol === Rol.cliente) {
    throw new BadRequestException(
      'Un empleado no puede convertirse en cliente. Crea un usuario nuevo.',
    );
  }
}

async function verificarUltimosActivos(
  repositorio: SeguridadRepository,
  tx: Transaccion,
  usuario: EstadoUsuarioBloqueado,
  solicitud: SolicitudActualizarUsuario,
  empresaId: number | null,
): Promise<void> {
  if (!usuario.activo) {
    return;
  }
  const sale =
    solicitud.activo === false || (solicitud.rol !== undefined && solicitud.rol !== usuario.rol);
  if (!sale) {
    return;
  }
  if (
    usuario.rol === Rol.dueno &&
    empresaId !== null &&
    (await repositorio.contarDuenosActivos(empresaId, tx)) <= 1
  ) {
    throw new BadRequestException('Debe quedar al menos un dueño activo');
  }
  if (
    usuario.rol === Rol.desarrollador &&
    (await repositorio.contarDesarrolladoresActivos(tx)) <= 1
  ) {
    throw new BadRequestException(MENSAJE_ULTIMO_DESARROLLADOR);
  }
}

export const MENSAJE_TELEFONO_REPETIDO = 'El teléfono ya está registrado';
export const MENSAJE_CORREO_REPETIDO = 'El correo ya está registrado';
export const MENSAJE_CONTRASENA_ACTUAL_INCORRECTA = 'La contraseña actual no es correcta';

function normalizarCorreo(correo: string): string {
  return correo.trim().toLowerCase();
}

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
    if (violaRestriccionUnica(restriccion, 'usuarios', 'correo')) {
      throw new ConflictException(MENSAJE_CORREO_REPETIDO);
    }
    if (violaRestriccionUnica(restriccion, 'usuarios', 'telefono')) {
      throw new ConflictException(mensajeTelefono);
    }
    throw error;
  }
}

function aResumen(usuario: Usuario): UsuarioResumen {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    telefono: usuario.telefono,
    correo: usuario.correo,
    rol: usuario.rol,
    activo: usuario.activo,
    creadoEn: usuario.creadoEn.toISOString(),
  };
}

@Injectable()
export class SeguridadService {
  constructor(
    private readonly repositorio: SeguridadRepository,
    private readonly jwt: JwtService,
    private readonly permisos: PermisosService,
  ) {}

  async iniciarSesion(solicitud: SolicitudInicioSesion): Promise<RespuestaInicioSesion> {
    const usuario = await this.repositorio.buscarUsuarioPorTelefonoSinEmpresa(
      'inicio-de-sesion',
      solicitud.telefono,
    );
    const contrasenaValida = await compare(
      solicitud.contrasena,
      usuario ? usuario.contrasenaHash : HASH_SIMULADO,
    );
    if (!usuario || !usuario.activo || !contrasenaValida) {
      throw new UnauthorizedException(MENSAJE_CREDENCIALES_INVALIDAS);
    }
    return this.emitirSesion(usuario);
  }

  async registrarCliente(solicitud: SolicitudRegistroCliente): Promise<RespuestaInicioSesion> {
    const correo = solicitud.correo ? normalizarCorreo(solicitud.correo) : null;
    if (
      await this.repositorio.buscarUsuarioPorTelefonoSinEmpresa(
        MOTIVO_REGISTRO_PUBLICO,
        solicitud.telefono,
      )
    ) {
      throw new ConflictException(MENSAJE_TELEFONO_CON_CUENTA);
    }
    if (
      correo &&
      (await this.repositorio.buscarUsuarioPorCorreoSinEmpresa(MOTIVO_REGISTRO_PUBLICO, correo))
    ) {
      throw new ConflictException(MENSAJE_CORREO_REPETIDO);
    }
    const datos = {
      nombre: solicitud.nombre,
      telefono: solicitud.telefono,
      correo,
      contrasenaHash: await hash(solicitud.contrasena, COSTO_HASH),
      rol: Rol.cliente,
    };
    const repositorio = this.repositorio;
    const usuario = await convertirConflicto(
      repositorio.enTransaccionDeRegistroPublico(async function (tx) {
        const creado = await repositorio.crearUsuarioEnTransaccion(tx, datos);
        const existente = await repositorio.bloquearClienteSinUsuario(
          tx,
          digitosDe(solicitud.telefono),
        );
        if (existente) {
          await repositorio.enlazarCliente(tx, existente.id, creado.id);
        } else {
          await repositorio.crearCliente(tx, {
            usuarioId: creado.id,
            nombre: solicitud.nombre,
            telefono: solicitud.telefono,
            direccion: solicitud.direccion,
          });
        }
        return creado;
      }),
      MENSAJE_TELEFONO_CON_CUENTA,
    );
    return this.emitirSesion(usuario);
  }

  private async emitirSesion(usuario: Usuario): Promise<RespuestaInicioSesion> {
    const carga: CargaToken = {
      sub: usuario.id,
      nombre: usuario.nombre,
      rol: usuario.rol,
      empresaId: usuario.empresaId,
    };
    const tokenAcceso = await this.jwt.signAsync(carga);
    return {
      tokenAcceso,
      usuario: { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol },
    };
  }

  async obtenerUsuarioVigente(id: number): Promise<UsuarioAutenticado | null> {
    const usuario = await this.repositorio.buscarUsuarioVigente(id);
    return usuario
      ? {
          sub: usuario.id,
          nombre: usuario.nombre,
          rol: usuario.rol,
          empresaId: usuario.empresaId,
          permisos: calcularPermisosEfectivos(usuario.rol, usuario.ajustes),
        }
      : null;
  }

  async validarSesion(token: string): Promise<UsuarioAutenticado | null> {
    let carga: CargaRecibida;
    try {
      carga = await this.jwt.verifyAsync<CargaRecibida>(token);
    } catch {
      return null;
    }
    const empresaId = empresaDeLaCarga(carga);
    if (empresaId === null || !Number.isInteger(carga.sub)) {
      return null;
    }
    const vigente = await this.obtenerUsuarioVigente(carga.sub);
    if (!vigente || vigente.empresaId !== empresaId) {
      return null;
    }
    return vigente;
  }

  async obtenerPerfil(id: number): Promise<PerfilPropio> {
    const vigente = await this.obtenerUsuarioVigente(id);
    const usuario = vigente ? await this.repositorio.buscarUsuarioPorId(id) : null;
    if (!vigente || !usuario) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return {
      id: vigente.sub,
      nombre: vigente.nombre,
      rol: vigente.rol,
      permisos: vigente.permisos,
      telefono: usuario.telefono,
      correo: usuario.correo,
    };
  }

  async actualizarPerfil(id: number, solicitud: SolicitudActualizarPerfil): Promise<PerfilPropio> {
    const telefono = solicitud.telefono;
    const correo =
      typeof solicitud.correo === 'string' ? normalizarCorreo(solicitud.correo) : solicitud.correo;
    const repositorio = this.repositorio;
    await convertirConflicto(
      repositorio.enTransaccion(async function (tx) {
        const usuario = await repositorio.bloquearUsuarioActivo(tx, id);
        if (!usuario) {
          throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
        }
        const cambiaTelefono = telefono !== undefined && telefono !== usuario.telefono;
        if (cambiaTelefono) {
          const otro = await repositorio.buscarUsuarioPorTelefono(telefono, tx);
          if (otro && otro.id !== id) {
            throw new ConflictException(MENSAJE_TELEFONO_REPETIDO);
          }
        }
        if (correo) {
          const otro = await repositorio.buscarUsuarioPorCorreo(correo, tx);
          if (otro && otro.id !== id) {
            throw new ConflictException(MENSAJE_CORREO_REPETIDO);
          }
        }
        await repositorio.actualizarUsuario(id, { telefono, correo }, tx);
        if (cambiaTelefono) {
          await repositorio.actualizarTelefonoCliente(tx, id, telefono);
        }
      }),
    );
    return this.obtenerPerfil(id);
  }

  async cambiarContrasena(id: number, solicitud: SolicitudCambiarContrasena): Promise<void> {
    const usuario = await this.repositorio.buscarUsuarioPorId(id);
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    if (!(await compare(solicitud.contrasenaActual, usuario.contrasenaHash))) {
      throw new BadRequestException(MENSAJE_CONTRASENA_ACTUAL_INCORRECTA);
    }
    await this.repositorio.actualizarContrasena(
      id,
      await hash(solicitud.contrasenaNueva, COSTO_HASH),
    );
  }

  async listarUsuarios(filtro: FiltroUsuarios): Promise<UsuarioResumen[]> {
    const usuarios = await this.repositorio.listarUsuarios(filtro);
    return usuarios.map(aResumen);
  }

  async obtenerUsuario(id: number): Promise<UsuarioResumen> {
    return aResumen(await this.obtenerUsuarioExistente(id));
  }

  async crearUsuario(solicitud: SolicitudCrearUsuario, actor: CargaToken): Promise<UsuarioResumen> {
    exigirDesarrolladorSiAplica(actor, solicitud.rol);
    rechazarClaseDesarrollador(null, solicitud.rol);
    const correo = solicitud.correo ? normalizarCorreo(solicitud.correo) : null;
    await this.verificarTelefonoDisponible(solicitud.telefono);
    if (correo) {
      await this.verificarCorreoDisponible(correo, null);
    }
    const datos = {
      nombre: solicitud.nombre,
      telefono: solicitud.telefono,
      correo,
      contrasenaHash: await hash(solicitud.contrasena, COSTO_HASH),
      rol: solicitud.rol,
    };
    const usuario = await convertirConflicto(
      solicitud.rol === 'cliente'
        ? this.repositorio.crearUsuarioCliente(datos, solicitud.direccion as string)
        : this.repositorio.crearUsuario(datos),
    );
    return aResumen(usuario);
  }

  async actualizarUsuario(
    id: number,
    solicitud: SolicitudActualizarUsuario,
    actual: CargaToken,
  ): Promise<UsuarioResumen> {
    const correo =
      typeof solicitud.correo === 'string' ? normalizarCorreo(solicitud.correo) : solicitud.correo;
    const cambios = {
      nombre: solicitud.nombre,
      correo,
      rol: solicitud.rol,
      activo: solicitud.activo,
    };
    const afectaRolesActivos = solicitud.rol !== undefined || solicitud.activo !== undefined;
    const repositorio = this.repositorio;
    const permisos = this.permisos;
    const verificarCorreo = this.verificarCorreoDisponible.bind(this);
    const actualizado = await convertirConflicto(
      repositorio.enTransaccion(async function (tx) {
        const empresaId = afectaRolesActivos
          ? await repositorio.buscarEmpresaDeUsuario(tx, id)
          : null;
        if (empresaId !== null) {
          await repositorio.bloquearDuenosActivos(tx, empresaId);
        }
        const usuario = await permisos.bloquearUsuario(tx, id);
        if (!usuario) {
          throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
        }
        if (afectaRolesActivos && usuario.rol === Rol.desarrollador) {
          await repositorio.bloquearDesarrolladoresActivos(tx);
        }
        validarActualizacion(usuario, solicitud, actual);
        await verificarUltimosActivos(repositorio, tx, usuario, solicitud, empresaId);
        if (correo) {
          await verificarCorreo(correo, id, tx);
        }
        const resultado = await repositorio.actualizarUsuario(id, cambios, tx);
        if (solicitud.rol !== undefined && solicitud.rol !== usuario.rol) {
          await permisos.limpiarAjustesPorCambioDeRol(tx, id, solicitud.rol, actual.sub);
        }
        return resultado;
      }),
    );
    return aResumen(actualizado);
  }

  async restablecerContrasena(
    id: number,
    solicitud: SolicitudRestablecerContrasena,
    actor: CargaToken,
  ): Promise<void> {
    const usuario = await this.obtenerUsuarioExistente(id);
    exigirDesarrolladorSiAplica(actor, usuario.rol);
    await this.repositorio.actualizarContrasena(id, await hash(solicitud.contrasena, COSTO_HASH));
  }

  private async obtenerUsuarioExistente(id: number): Promise<Usuario> {
    const usuario = await this.repositorio.buscarUsuarioPorId(id);
    if (!usuario) {
      throw new NotFoundException(MENSAJE_USUARIO_INEXISTENTE);
    }
    return usuario;
  }

  private async verificarTelefonoDisponible(telefono: string): Promise<void> {
    const existente = await this.repositorio.buscarUsuarioPorTelefono(telefono);
    if (existente) {
      throw new ConflictException(MENSAJE_TELEFONO_REPETIDO);
    }
  }

  private async verificarCorreoDisponible(
    correo: string,
    idPropio: number | null,
    tx?: Transaccion,
  ): Promise<void> {
    const existente = await this.repositorio.buscarUsuarioPorCorreo(correo, tx);
    if (existente && existente.id !== idPropio) {
      throw new ConflictException(MENSAJE_CORREO_REPETIDO);
    }
  }
}
