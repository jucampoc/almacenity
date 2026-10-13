import { Injectable } from '@nestjs/common';
import type { FiltroUsuarios } from '@almacenity/tipos';
import { Prisma, Rol, Usuario } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface DatosNuevoUsuario {
  nombre: string;
  telefono: string;
  correo: string | null;
  contrasenaHash: string;
  rol: Rol;
}

export type Transaccion = Prisma.TransactionClient;

export interface DatosNuevoCliente {
  usuarioId: number;
  nombre: string;
  telefono: string;
  direccion: string;
}

function crearUsuarioEn(tx: Transaccion, datos: DatosNuevoUsuario): Promise<Usuario> {
  return tx.usuario.create({ data: datos });
}

async function crearClienteEn(tx: Transaccion, datos: DatosNuevoCliente): Promise<void> {
  await tx.cliente.create({ data: datos });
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
    return this.enTransaccion(async function (tx) {
      const usuario = await crearUsuarioEn(tx, datos);
      await crearClienteEn(tx, {
        usuarioId: usuario.id,
        nombre: datos.nombre,
        telefono: datos.telefono,
        direccion,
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

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(operacion);
  }

  crearUsuarioEnTransaccion(tx: Transaccion, datos: DatosNuevoUsuario): Promise<Usuario> {
    return crearUsuarioEn(tx, datos);
  }

  async bloquearClienteSinUsuario(
    tx: Transaccion,
    digitosTelefono: string,
  ): Promise<{ id: number } | null> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT c.id
      FROM clientes c
      WHERE c.usuario_id IS NULL
        AND c.activo
        AND regexp_replace(c.telefono, '[^0-9]', '', 'g') = ${digitosTelefono}
      ORDER BY c.creado_en, c.id
      LIMIT 1
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async enlazarCliente(tx: Transaccion, clienteId: number, usuarioId: number): Promise<void> {
    await tx.cliente.update({ where: { id: clienteId }, data: { usuarioId } });
  }

  crearCliente(tx: Transaccion, datos: DatosNuevoCliente): Promise<void> {
    return crearClienteEn(tx, datos);
  }
}
