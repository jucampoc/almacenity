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
  calcularPermisosDeRol,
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
import { ClaseUsuario, Rol, type Usuario } from '../generated/prisma/client';
import { EMPRESA_INICIAL_ID } from '../comun/contexto/contexto-peticion';
import { MENSAJE_SESION_INVALIDA } from '../comun/mensajes';
import { violaLlaveForanea } from '../comun/prisma/llave-foranea';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { MENSAJE_ROL_INEXISTENTE, MENSAJE_SOLO_DUENO } from './roles/roles.service';
import { MENSAJES_USUARIO } from './dto/mensajes-usuario';
import {
  SeguridadRepository,
  type RolParaAsignar,
  type Transaccion,
  type UsuarioConRol,
  type UsuarioParaCambio,
} from './seguridad.repository';

const HASH_SIMULADO = '$2b$10$mEAl1vy8yY9Yzadfaq944.kFrkIovhk/qCgDQTskVB722i/UCG.Ai';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
const COSTO_HASH = 10;
export const MENSAJE_SOLO_DESARROLLADOR =
  'Solo un desarrollador puede crear o modificar usuarios desarrolladores';
export const MENSAJE_ULTIMO_DESARROLLADOR = 'Debe quedar al menos un desarrollador activo';
export const MENSAJE_DESARROLLADOR_PLATAFORMA =
  'El rol desarrollador se asigna y se retira desde la plataforma, no desde una empresa';

const MOTIVO_REGISTRO_PUBLICO = 'ruta-publica-hasta-fase-13';
const MENSAJE_SIN_ROL_CLIENTE = 'La empresa no tiene el rol Cliente';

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

export const MENSAJE_ROL_DOBLE = 'Indica el rol con rolId o con rol, no con ambos';
export const MENSAJE_ROL_OBLIGATORIO = 'Indica el rol del usuario con rolId';
const ROLES_EMPLEADO: readonly Rol[] = [Rol.encargada, Rol.empacador, Rol.distribuidor];

interface RolResuelto {
  rol: Rol;
  clase: ClaseUsuario;
  rolId: number;
}

function exigirDueno(actor: UsuarioAutenticado): void {
  if (actor.clase !== ClaseUsuario.dueno) {
    throw new ForbiddenException(MENSAJE_SOLO_DUENO);
  }
}

function rolHeredado(destino: RolParaAsignar, anterior: Rol | null): Rol {
  if (destino.rolOrigen) {
    return destino.rolOrigen;
  }
  if (destino.clase === ClaseUsuario.dueno) {
    return Rol.dueno;
  }
  if (destino.clase === ClaseUsuario.cliente) {
    return Rol.cliente;
  }
  return anterior !== null && ROLES_EMPLEADO.includes(anterior) ? anterior : Rol.empacador;
}

async function resolverRol(
  repositorio: SeguridadRepository,
  tx: Transaccion,
  solicitud: { rol?: Rol; rolId?: number },
  anterior: Rol | null,
): Promise<RolResuelto | null> {
  if (solicitud.rol !== undefined && solicitud.rolId !== undefined) {
    throw new BadRequestException(MENSAJE_ROL_DOBLE);
  }
  if (solicitud.rol === undefined && solicitud.rolId === undefined) {
    return null;
  }
  if (solicitud.rol === Rol.desarrollador) {
    throw new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA);
  }
  const destino =
    solicitud.rolId !== undefined
      ? await repositorio.buscarRolParaAsignar(tx, solicitud.rolId)
      : await repositorio.buscarRolPredeterminado(tx, solicitud.rol as Rol);
  if (!destino) {
    throw new BadRequestException(MENSAJE_ROL_INEXISTENTE);
  }
  return { rol: rolHeredado(destino, anterior), clase: destino.clase, rolId: destino.id };
}

function exigirDesarrolladorSiAplica(actor: CargaToken, ...roles: Rol[]): void {
  if (actor.rol !== Rol.desarrollador && roles.includes(Rol.desarrollador)) {
    throw new ForbiddenException(MENSAJE_SOLO_DESARROLLADOR);
  }
}
const MENSAJE_USUARIO_INEXISTENTE = 'El usuario no existe';

function validarActualizacion(
  usuario: UsuarioParaCambio,
  destino: RolResuelto | null,
  solicitud: SolicitudActualizarUsuario,
  actor: CargaToken,
): void {
  exigirDesarrolladorSiAplica(actor, usuario.rol);
  if (destino !== null && usuario.clase === ClaseUsuario.desarrollador) {
    throw new ForbiddenException(MENSAJE_DESARROLLADOR_PLATAFORMA);
  }
  const cambiaClase = destino !== null && destino.clase !== usuario.clase;
  if (usuario.id === actor.sub && solicitud.activo === false) {
    throw new BadRequestException('No puedes desactivar tu propio usuario');
  }
  if (usuario.id === actor.sub && usuario.clase === ClaseUsuario.dueno && cambiaClase) {
    throw new BadRequestException('No puedes quitarte el rol de dueño');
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
    throw new BadRequestException('Debe quedar al menos un dueño activo');
  }
  if (
    usuario.clase === ClaseUsuario.desarrollador &&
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

function aResumen(usuario: UsuarioConRol): UsuarioResumen {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    telefono: usuario.telefono,
    correo: usuario.correo,
    rol: usuario.rol,
    clase: usuario.clase,
    rolAsignado: usuario.rolAsignado,
    activo: usuario.activo,
    creadoEn: usuario.creadoEn.toISOString(),
  };
}

@Injectable()
export class SeguridadService {
  constructor(
    private readonly repositorio: SeguridadRepository,
    private readonly jwt: JwtService,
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
    const contrasenaHash = await hash(solicitud.contrasena, COSTO_HASH);
    const repositorio = this.repositorio;
    const usuario = await convertirConflicto(
      repositorio.enTransaccionDeRegistroPublico(async function (tx) {
        const rolCliente = await repositorio.buscarRolCliente(tx, EMPRESA_INICIAL_ID);
        if (!rolCliente) {
          throw new Error(MENSAJE_SIN_ROL_CLIENTE);
        }
        const creado = await repositorio.crearUsuarioEnTransaccion(tx, {
          nombre: solicitud.nombre,
          telefono: solicitud.telefono,
          correo,
          contrasenaHash,
          rol: Rol.cliente,
          clase: ClaseUsuario.cliente,
          rolId: rolCliente.id,
        });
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

  async obtenerUsuarioVigente(id: number, empresaId: number): Promise<UsuarioAutenticado | null> {
    const usuario = await this.repositorio.buscarUsuarioVigente(id, empresaId);
    return usuario
      ? {
          sub: usuario.id,
          nombre: usuario.nombre,
          rol: usuario.rol,
          empresaId: usuario.empresaId,
          clase: usuario.clase,
          rolAsignado:
            usuario.rolId !== null && usuario.rolNombre !== null
              ? { id: usuario.rolId, nombre: usuario.rolNombre, clase: usuario.clase }
              : null,
          permisos: calcularPermisosDeRol(usuario.clase, usuario.permisos),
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
    const vigente = await this.obtenerUsuarioVigente(carga.sub, empresaId);
    if (!vigente || vigente.empresaId !== empresaId) {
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
      rol: vigente.rol,
      permisos: vigente.permisos,
      telefono: usuario.telefono,
      correo: usuario.correo,
      clase: vigente.clase,
      rolAsignado: vigente.rolAsignado,
    };
  }

  async actualizarPerfil(
    id: number,
    empresaId: number,
    solicitud: SolicitudActualizarPerfil,
  ): Promise<PerfilPropio> {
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
    return this.obtenerPerfil(id, empresaId);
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

  async crearUsuario(
    solicitud: SolicitudCrearUsuario,
    actor: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    exigirDueno(actor);
    const correo = solicitud.correo ? normalizarCorreo(solicitud.correo) : null;
    await this.verificarTelefonoDisponible(solicitud.telefono);
    if (correo) {
      await this.verificarCorreoDisponible(correo, null);
    }
    const contrasenaHash = await hash(solicitud.contrasena, COSTO_HASH);
    const repositorio = this.repositorio;
    const usuario = await convertirConflicto(
      convertirRolEliminado(
        repositorio.enTransaccion(async function (tx) {
          const destino = await resolverRol(repositorio, tx, solicitud, null);
          if (!destino) {
            throw new BadRequestException(MENSAJE_ROL_OBLIGATORIO);
          }
          if (destino.clase === ClaseUsuario.cliente && !solicitud.direccion) {
            throw new BadRequestException(MENSAJES_USUARIO.direccionObligatoria);
          }
          const creado = await repositorio.crearUsuario(tx, {
            nombre: solicitud.nombre,
            telefono: solicitud.telefono,
            correo,
            contrasenaHash,
            ...destino,
          });
          if (destino.clase === ClaseUsuario.cliente) {
            await repositorio.crearClienteDeUsuario(tx, creado, solicitud.direccion as string);
          }
          return creado;
        }),
      ),
    );
    return aResumen(usuario);
  }

  async actualizarUsuario(
    id: number,
    solicitud: SolicitudActualizarUsuario,
    actual: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    const correo =
      typeof solicitud.correo === 'string' ? normalizarCorreo(solicitud.correo) : solicitud.correo;
    const asignaRol = solicitud.rol !== undefined || solicitud.rolId !== undefined;
    if (asignaRol) {
      exigirDueno(actual);
    }
    const afectaRolesActivos = asignaRol || solicitud.activo !== undefined;
    const repositorio = this.repositorio;
    const verificarCorreo = this.verificarCorreoDisponible.bind(this);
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
          if (afectaRolesActivos && usuario.clase === ClaseUsuario.desarrollador) {
            await repositorio.bloquearDesarrolladoresActivos(tx);
          }
          exigirDesarrolladorSiAplica(actual, usuario.rol);
          const destino = asignaRol
            ? await resolverRol(repositorio, tx, solicitud, usuario.rol)
            : null;
          validarActualizacion(usuario, destino, solicitud, actual);
          await verificarUltimosActivos(repositorio, tx, usuario, destino, solicitud, empresaId);
          if (correo) {
            await verificarCorreo(correo, id, tx);
          }
          return repositorio.actualizarUsuario(
            id,
            {
              nombre: solicitud.nombre,
              correo,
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

  async restablecerContrasena(
    id: number,
    solicitud: SolicitudRestablecerContrasena,
    actor: UsuarioAutenticado,
  ): Promise<void> {
    const usuario = await this.obtenerUsuarioExistente(id);
    exigirDesarrolladorSiAplica(actor, usuario.rol);
    await this.repositorio.actualizarContrasena(id, await hash(solicitud.contrasena, COSTO_HASH));
  }

  private async obtenerUsuarioExistente(id: number): Promise<UsuarioConRol> {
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
