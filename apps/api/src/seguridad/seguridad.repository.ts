import { Injectable } from '@nestjs/common';
import type { AjustePermisoUsuario, FiltroUsuarios } from '@almacenity/tipos';
import { Prisma, Rol, Usuario } from '../generated/prisma/client';
import { EMPRESA_INICIAL_ID, empresaExigida } from '../comun/contexto/contexto-peticion';
import {
  MOTIVO_RUTA_PUBLICA,
  PrismaService,
  type MotivoSinEmpresa,
} from '../prisma/prisma.service';

export interface DatosNuevoUsuario {
  nombre: string;
  telefono: string;
  correo: string | null;
  contrasenaHash: string;
  rol: Rol;
}

export type Transaccion = Prisma.TransactionClient;

const CLAVE_BLOQUEO_DUENOS_ACTIVOS = 'usuarios.duenos_activos';
const CLAVE_BLOQUEO_DESARROLLADORES_ACTIVOS = 'usuarios.roles_activos';

export interface UsuarioVigente {
  id: number;
  nombre: string;
  rol: Rol;
  empresaId: number;
  ajustes: AjustePermisoUsuario[];
}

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

function crearUsuarioDeEmpresa(tx: Transaccion, datos: DatosNuevoUsuario): Promise<Usuario> {
  return tx.usuario.create({ data: { ...datos, empresaId: empresaExigida() } });
}

export interface CambiosUsuario {
  nombre?: string;
  telefono?: string;
  correo?: string | null;
  rol?: Rol;
  activo?: boolean;
}

@Injectable()
export class SeguridadRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarUsuarioPorTelefono(telefono: string, tx?: Transaccion): Promise<Usuario | null> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.findUnique({ where: { telefono, empresaId: empresaExigida() } });
    });
  }

  buscarUsuarioPorTelefonoSinEmpresa(
    motivo: MotivoSinEmpresa,
    telefono: string,
  ): Promise<Usuario | null> {
    return this.prisma.fueraDeEmpresa(motivo, function (cliente) {
      return cliente.usuario.findUnique({ where: { telefono } });
    });
  }

  buscarUsuarioPorId(id: number): Promise<Usuario | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findUnique({ where: { id, empresaId: empresaExigida() } });
    });
  }

  async buscarUsuarioVigente(id: number): Promise<UsuarioVigente | null> {
    const filas = await this.prisma.fueraDeEmpresa('validacion-de-sesion', function (cliente) {
      return cliente.$queryRaw<UsuarioVigente[]>`
      SELECT
        u.id,
        u.nombre,
        u.rol,
        u.empresa_id AS "empresaId",
        COALESCE(
          json_agg(json_build_object('permiso', p.permiso, 'tipo', p.tipo))
            FILTER (WHERE p.id IS NOT NULL),
          '[]'::json
        ) AS ajustes
      FROM usuarios u
      LEFT JOIN usuario_permisos p ON p.usuario_id = u.id AND p.empresa_id = u.empresa_id
      WHERE u.id = ${id} AND u.activo
      GROUP BY u.id`;
    });
    return filas[0] ?? null;
  }

  buscarUsuarioPorCorreo(correo: string, tx?: Transaccion): Promise<Usuario | null> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.findUnique({ where: { correo, empresaId: empresaExigida() } });
    });
  }

  buscarUsuarioPorCorreoSinEmpresa(
    motivo: MotivoSinEmpresa,
    correo: string,
  ): Promise<Usuario | null> {
    return this.prisma.fueraDeEmpresa(motivo, function (cliente) {
      return cliente.usuario.findUnique({ where: { correo } });
    });
  }

  async bloquearUsuarioActivo(tx: Transaccion, id: number): Promise<Usuario | null> {
    const empresaId = empresaExigida();
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM usuarios
      WHERE id = ${id} AND empresa_id = ${empresaId} AND activo
      FOR UPDATE`;
    return filas.length > 0 ? tx.usuario.findUnique({ where: { id, empresaId } }) : null;
  }

  async actualizarTelefonoCliente(
    tx: Transaccion,
    usuarioId: number,
    telefono: string,
  ): Promise<void> {
    await tx.cliente.updateMany({
      where: { usuarioId, empresaId: empresaExigida() },
      data: { telefono },
    });
  }

  listarUsuarios(filtro: FiltroUsuarios): Promise<Usuario[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findMany({
        where: {
          empresaId: empresaExigida(),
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
    });
  }

  crearUsuario(datos: DatosNuevoUsuario): Promise<Usuario> {
    return this.prisma.enEmpresa(function (tx) {
      return crearUsuarioDeEmpresa(tx, datos);
    });
  }

  crearUsuarioCliente(datos: DatosNuevoUsuario, direccion: string): Promise<Usuario> {
    return this.enTransaccion(async function (tx) {
      const usuario = await crearUsuarioDeEmpresa(tx, datos);
      await tx.cliente.create({
        data: {
          empresaId: usuario.empresaId,
          usuarioId: usuario.id,
          nombre: datos.nombre,
          telefono: datos.telefono,
          direccion,
        },
      });
      return usuario;
    });
  }

  actualizarUsuario(id: number, cambios: CambiosUsuario, tx?: Transaccion): Promise<Usuario> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.update({ where: { id, empresaId: empresaExigida() }, data: cambios });
    });
  }

  actualizarContrasena(id: number, contrasenaHash: string): Promise<Usuario> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.update({
        where: { id, empresaId: empresaExigida() },
        data: { contrasenaHash },
      });
    });
  }

  contarDuenosActivos(empresaId: number, tx?: Transaccion): Promise<number> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.count({ where: { empresaId, rol: Rol.dueno, activo: true } });
    });
  }

  contarDesarrolladoresActivos(tx?: Transaccion): Promise<number> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.count({ where: { rol: Rol.desarrollador, activo: true } });
    });
  }

  async buscarEmpresaDeUsuario(tx: Transaccion, id: number): Promise<number | null> {
    const usuario = await tx.usuario.findUnique({
      where: { id, empresaId: empresaExigida() },
      select: { empresaId: true },
    });
    return usuario?.empresaId ?? null;
  }

  async bloquearDuenosActivos(tx: Transaccion, empresaId: number): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${CLAVE_BLOQUEO_DUENOS_ACTIVOS}::text, ${empresaId}::bigint))`;
  }

  async bloquearDesarrolladoresActivos(tx: Transaccion): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${CLAVE_BLOQUEO_DESARROLLADORES_ACTIVOS}, 0))`;
  }

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  enTransaccionDeRegistroPublico<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, EMPRESA_INICIAL_ID, operacion);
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
