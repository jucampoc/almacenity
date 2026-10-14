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
  type PerfilUsuario,
  type RespuestaInicioSesion,
  type SolicitudActualizarUsuario,
  type SolicitudCrearUsuario,
  type SolicitudInicioSesion,
  type SolicitudRegistroCliente,
  type SolicitudRestablecerContrasena,
  type UsuarioResumen,
} from '@almacenity/tipos';
import { MENSAJE_TELEFONO_CON_CUENTA } from '@almacenity/tipos';
import { Rol, type Usuario } from '../generated/prisma/client';
import { MENSAJE_SESION_INVALIDA } from '../comun/mensajes';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { PermisosService } from './permisos/permisos.service';
import { SeguridadRepository } from './seguridad.repository';

const HASH_SIMULADO = '$2b$10$mEAl1vy8yY9Yzadfaq944.kFrkIovhk/qCgDQTskVB722i/UCG.Ai';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
const COSTO_HASH = 10;
export const MENSAJE_SOLO_DESARROLLADOR =
  'Solo un desarrollador puede crear o modificar usuarios desarrolladores';
export const MENSAJE_ULTIMO_DESARROLLADOR = 'Debe quedar al menos un desarrollador activo';

function exigirDesarrolladorSiAplica(actor: CargaToken, ...roles: Rol[]): void {
  if (actor.rol !== Rol.desarrollador && roles.includes(Rol.desarrollador)) {
    throw new ForbiddenException(MENSAJE_SOLO_DESARROLLADOR);
  }
}
const MENSAJE_TELEFONO_REPETIDO = 'El teléfono ya está registrado';
const MENSAJE_CORREO_REPETIDO = 'El correo ya está registrado';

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
    const usuario = await this.repositorio.buscarUsuarioPorTelefono(solicitud.telefono);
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
    if (await this.repositorio.buscarUsuarioPorTelefono(solicitud.telefono)) {
      throw new ConflictException(MENSAJE_TELEFONO_CON_CUENTA);
    }
    if (correo) {
      await this.verificarCorreoDisponible(correo, null);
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
      repositorio.enTransaccion(async function (tx) {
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
    const carga: CargaToken = { sub: usuario.id, nombre: usuario.nombre, rol: usuario.rol };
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
          permisos: calcularPermisosEfectivos(usuario.rol, usuario.ajustes),
        }
      : null;
  }

  async obtenerPerfil(id: number): Promise<PerfilUsuario> {
    const vigente = await this.obtenerUsuarioVigente(id);
    if (!vigente) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return {
      id: vigente.sub,
      nombre: vigente.nombre,
      rol: vigente.rol,
      permisos: vigente.permisos,
    };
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
    const usuario = await this.obtenerUsuarioExistente(id);
    exigirDesarrolladorSiAplica(actual, usuario.rol, ...(solicitud.rol ? [solicitud.rol] : []));
    const desactiva = solicitud.activo === false;
    const quitaRolDueno = solicitud.rol !== undefined && solicitud.rol !== 'dueno';
    const quitaRolDesarrollador =
      solicitud.rol !== undefined && solicitud.rol !== Rol.desarrollador;
    const cambiaRol = solicitud.rol !== undefined && solicitud.rol !== usuario.rol;
    const correo =
      typeof solicitud.correo === 'string' ? normalizarCorreo(solicitud.correo) : solicitud.correo;

    if (id === actual.sub && desactiva) {
      throw new BadRequestException('No puedes desactivar tu propio usuario');
    }
    if (id === actual.sub && usuario.rol === 'dueno' && quitaRolDueno) {
      throw new BadRequestException('No puedes quitarte el rol de dueño');
    }
    if (id === actual.sub && usuario.rol === Rol.desarrollador && quitaRolDesarrollador) {
      throw new BadRequestException('No puedes quitarte el rol de desarrollador');
    }
    if (cambiaRol && usuario.rol === 'cliente') {
      throw new BadRequestException(
        'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
      );
    }
    if (cambiaRol && solicitud.rol === 'cliente') {
      throw new BadRequestException(
        'Un empleado no puede convertirse en cliente. Crea un usuario nuevo.',
      );
    }
    if (usuario.rol === 'dueno' && usuario.activo && (desactiva || quitaRolDueno)) {
      const duenosActivos = await this.repositorio.contarDuenosActivos();
      if (duenosActivos <= 1) {
        throw new BadRequestException('Debe quedar al menos un dueño activo');
      }
    }
    if (
      usuario.rol === Rol.desarrollador &&
      usuario.activo &&
      (desactiva || quitaRolDesarrollador)
    ) {
      const desarrolladoresActivos = await this.repositorio.contarDesarrolladoresActivos();
      if (desarrolladoresActivos <= 1) {
        throw new BadRequestException(MENSAJE_ULTIMO_DESARROLLADOR);
      }
    }
    if (correo) {
      await this.verificarCorreoDisponible(correo, id);
    }

    const cambios = {
      nombre: solicitud.nombre,
      correo,
      rol: solicitud.rol,
      activo: solicitud.activo,
    };
    const repositorio = this.repositorio;
    const permisos = this.permisos;
    const actualizado = await convertirConflicto(
      cambiaRol
        ? repositorio.enTransaccion(async function (tx) {
            const anterior = await permisos.bloquearUsuario(tx, id);
            const resultado = await repositorio.actualizarUsuario(id, cambios, tx);
            if (anterior && anterior.rol !== resultado.rol) {
              await permisos.limpiarAjustesPorCambioDeRol(tx, id, resultado.rol, actual.sub);
            }
            return resultado;
          })
        : repositorio.actualizarUsuario(id, cambios),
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
      throw new NotFoundException('El usuario no existe');
    }
    return usuario;
  }

  private async verificarTelefonoDisponible(telefono: string): Promise<void> {
    const existente = await this.repositorio.buscarUsuarioPorTelefono(telefono);
    if (existente) {
      throw new ConflictException(MENSAJE_TELEFONO_REPETIDO);
    }
  }

  private async verificarCorreoDisponible(correo: string, idPropio: number | null): Promise<void> {
    const existente = await this.repositorio.buscarUsuarioPorCorreo(correo);
    if (existente && existente.id !== idPropio) {
      throw new ConflictException(MENSAJE_CORREO_REPETIDO);
    }
  }
}
