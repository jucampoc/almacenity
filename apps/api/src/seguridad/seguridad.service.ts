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
import { SeguridadRepository } from './seguridad.repository';

const HASH_SIMULADO = '$2b$10$mEAl1vy8yY9Yzadfaq944.kFrkIovhk/qCgDQTskVB722i/UCG.Ai';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
const COSTO_HASH = 10;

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

  async crearUsuario(solicitud: SolicitudCrearUsuario): Promise<UsuarioResumen> {
    const correo = solicitud.correo ?? null;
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
    const usuario =
      solicitud.rol === 'cliente'
        ? await this.repositorio.crearUsuarioCliente(datos, solicitud.direccion as string)
        : await this.repositorio.crearUsuario(datos);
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

    if (id === actual.sub && desactiva) {
      throw new BadRequestException('No puedes desactivar tu propio usuario');
    }
    if (id === actual.sub && quitaRolDueno) {
      throw new BadRequestException('No puedes quitarte el rol de dueño');
    }
    if (usuario.rol === 'dueno' && usuario.activo && (desactiva || quitaRolDueno)) {
      const duenosActivos = await this.repositorio.contarDuenosActivos();
      if (duenosActivos <= 1) {
        throw new BadRequestException('Debe quedar al menos un dueño activo');
      }
    }
    if (solicitud.correo) {
      await this.verificarCorreoDisponible(solicitud.correo, id);
    }

    const actualizado = await this.repositorio.actualizarUsuario(id, {
      nombre: solicitud.nombre,
      correo: solicitud.correo,
      rol: solicitud.rol,
      activo: solicitud.activo,
    });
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
      throw new ConflictException('El teléfono ya está registrado');
    }
  }

  private async verificarCorreoDisponible(correo: string, idPropio: number | null): Promise<void> {
    const existente = await this.repositorio.buscarUsuarioPorCorreo(correo);
    if (existente && existente.id !== idPropio) {
      throw new ConflictException('El correo ya está registrado');
    }
  }
}
