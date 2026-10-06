import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import type {
  CargaToken,
  RespuestaInicioSesion,
  SolicitudInicioSesion,
  UsuarioSesion,
} from '@almacenity/tipos';
import { SeguridadRepository } from './seguridad.repository';

const HASH_SIMULADO = '$2b$10$mEAl1vy8yY9Yzadfaq944.kFrkIovhk/qCgDQTskVB722i/UCG.Ai';
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas';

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

  async obtenerPerfil(id: number): Promise<UsuarioSesion> {
    const usuario = await this.repositorio.buscarUsuarioPorId(id);
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException();
    }
    return { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol };
  }
}
