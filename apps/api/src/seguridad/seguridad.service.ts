import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import type {
  CargaToken,
  FiltroUsuarios,
  RespuestaInicioSesion,
  SolicitudActualizarUsuario,
  SolicitudCrearUsuario,
  SolicitudInicioSesion,
  SolicitudRestablecerContrasena,
  UsuarioResumen,
  UsuarioSesion,
} from '@almacenity/tipos';
import type { Usuario } from '../generated/prisma/client';
import { MENSAJE_SESION_INVALIDA } from '../comun/mensajes';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import { SeguridadRepository } from './seguridad.repository';

const HASH_SIMULADO = '$2b$10$mEAl1vy8yY9Yzadfaq944.kFrkIovhk/qCgDQTskVB722i/UCG.Ai';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
const COSTO_HASH = 10;
const MENSAJE_TELEFONO_REPETIDO = 'El teléfono ya está registrado';
const MENSAJE_CORREO_REPETIDO = 'El correo ya está registrado';

function normalizarCorreo(correo: string): string {
  return correo.trim().toLowerCase();
}

async function convertirConflicto<T>(operacion: Promise<T>): Promise<T> {
  try {
    return await operacion;
  } catch (error) {
    const restriccion = restriccionUnica(error);
    if (violaRestriccionUnica(restriccion, 'usuarios', 'correo')) {
      throw new ConflictException(MENSAJE_CORREO_REPETIDO);
    }
    if (violaRestriccionUnica(restriccion, 'usuarios', 'telefono')) {
      throw new ConflictException(MENSAJE_TELEFONO_REPETIDO);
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
    const carga: CargaToken = { sub: usuario.id, nombre: usuario.nombre, rol: usuario.rol };
    const tokenAcceso = await this.jwt.signAsync(carga);
    return {
      tokenAcceso,
      usuario: { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol },
    };
  }

  async obtenerUsuarioVigente(id: number): Promise<CargaToken | null> {
    const usuario = await this.repositorio.buscarUsuarioVigente(id);
    return usuario ? { sub: usuario.id, nombre: usuario.nombre, rol: usuario.rol } : null;
  }

  async obtenerPerfil(id: number): Promise<UsuarioSesion> {
    const vigente = await this.obtenerUsuarioVigente(id);
    if (!vigente) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return { id: vigente.sub, nombre: vigente.nombre, rol: vigente.rol };
  }

  async listarUsuarios(filtro: FiltroUsuarios): Promise<UsuarioResumen[]> {
    const usuarios = await this.repositorio.listarUsuarios(filtro);
    return usuarios.map(aResumen);
  }

  async obtenerUsuario(id: number): Promise<UsuarioResumen> {
    return aResumen(await this.obtenerUsuarioExistente(id));
  }

  async crearUsuario(solicitud: SolicitudCrearUsuario): Promise<UsuarioResumen> {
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
    const desactiva = solicitud.activo === false;
    const quitaRolDueno = solicitud.rol !== undefined && solicitud.rol !== 'dueno';
    const cambiaRol = solicitud.rol !== undefined && solicitud.rol !== usuario.rol;
    const correo =
      typeof solicitud.correo === 'string' ? normalizarCorreo(solicitud.correo) : solicitud.correo;

    if (id === actual.sub && desactiva) {
      throw new BadRequestException('No puedes desactivar tu propio usuario');
    }
    if (id === actual.sub && quitaRolDueno) {
      throw new BadRequestException('No puedes quitarte el rol de dueño');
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
    if (correo) {
      await this.verificarCorreoDisponible(correo, id);
    }

    const actualizado = await convertirConflicto(
      this.repositorio.actualizarUsuario(id, {
        nombre: solicitud.nombre,
        correo,
        rol: solicitud.rol,
        activo: solicitud.activo,
      }),
    );
    return aResumen(actualizado);
  }

  async restablecerContrasena(
    id: number,
    solicitud: SolicitudRestablecerContrasena,
  ): Promise<void> {
    await this.obtenerUsuarioExistente(id);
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
