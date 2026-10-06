import { Injectable } from '@nestjs/common';
import type { FiltroUsuarios } from '@almacenity/tipos';
import { Rol, Usuario } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface DatosNuevoUsuario {
  nombre: string;
  telefono: string;
  correo: string | null;
  contrasenaHash: string;
  rol: Rol;
}

export interface CambiosUsuario {
  nombre?: string;
  correo?: string | null;
  rol?: Rol;
  activo?: boolean;
}

@Injectable()
export class SeguridadRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarUsuarioPorTelefono(telefono: string): Promise<Usuario | null> {
    return this.prisma.usuario.findUnique({ where: { telefono } });
  }

  buscarUsuarioPorId(id: number): Promise<Usuario | null> {
    return this.prisma.usuario.findUnique({ where: { id } });
  }

  buscarUsuarioVigente(id: number): Promise<Pick<Usuario, 'id' | 'nombre' | 'rol'> | null> {
    return this.prisma.usuario.findFirst({
      where: { id, activo: true },
      select: { id: true, nombre: true, rol: true },
    });
  }

  buscarUsuarioPorCorreo(correo: string): Promise<Usuario | null> {
    return this.prisma.usuario.findUnique({ where: { correo } });
  }

  listarUsuarios(filtro: FiltroUsuarios): Promise<Usuario[]> {
    return this.prisma.usuario.findMany({
      where: {
        rol: filtro.rol,
        OR: filtro.busqueda
          ? [
              { nombre: { contains: filtro.busqueda, mode: 'insensitive' } },
              { telefono: { contains: filtro.busqueda } },
            ]
          : undefined,
      },
      orderBy: { nombre: 'asc' },
    });
  }

  crearUsuario(datos: DatosNuevoUsuario): Promise<Usuario> {
    return this.prisma.usuario.create({ data: datos });
  }

  crearUsuarioCliente(datos: DatosNuevoUsuario, direccion: string): Promise<Usuario> {
    return this.prisma.$transaction(async function (tx) {
      const usuario = await tx.usuario.create({ data: datos });
      await tx.cliente.create({
        data: {
          usuarioId: usuario.id,
          nombre: datos.nombre,
          telefono: datos.telefono,
          direccion,
        },
      });
      return usuario;
    });
  }

  actualizarUsuario(id: number, cambios: CambiosUsuario): Promise<Usuario> {
    return this.prisma.usuario.update({ where: { id }, data: cambios });
  }

  actualizarContrasena(id: number, contrasenaHash: string): Promise<Usuario> {
    return this.prisma.usuario.update({ where: { id }, data: { contrasenaHash } });
  }

  contarDuenosActivos(): Promise<number> {
    return this.prisma.usuario.count({ where: { rol: Rol.dueno, activo: true } });
  }
}
