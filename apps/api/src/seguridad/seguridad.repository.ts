import { Injectable } from '@nestjs/common';
import type { FiltroUsuarios } from '@almacenity/tipos';
import { ClaseUsuario, Prisma, Usuario } from '../generated/prisma/client';
import { empresaExigida } from '../comun/contexto/contexto-peticion';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from '../prisma/prisma.service';

export interface DatosNuevoUsuario {
  nombre: string;
  telefono: string;
  correo: string | null;
  contrasenaHash: string;
  clase: ClaseUsuario;
  rolId: number | null;
}

export const SELECCION_ROL_ASIGNADO = { select: { id: true, nombre: true, clase: true } } as const;

export type UsuarioConRol = Prisma.UsuarioGetPayload<{
  include: { rolAsignado: typeof SELECCION_ROL_ASIGNADO };
}>;

export interface RolParaAsignar {
  id: number;
  nombre: string;
  clase: ClaseUsuario;
}

export interface UsuarioParaCambio {
  id: number;
  clase: ClaseUsuario;
  rolId: number | null;
  activo: boolean;
}

export type Transaccion = Prisma.TransactionClient;

const CLAVE_BLOQUEO_DUENOS_ACTIVOS = 'usuarios.duenos_activos';
const CLAVE_BLOQUEO_DESARROLLADORES_ACTIVOS = 'usuarios.roles_activos';

export interface UsuarioVigente {
  id: number;
  nombre: string;
  clase: ClaseUsuario;
  empresaId: number;
  rolId: number | null;
  rolNombre: string | null;
  permisos: string[];
  empresaSuspendida: boolean;
  versionCredencial: number;
}

export interface DatosNuevoCliente {
  usuarioId: number;
  nombre: string;
  telefono: string;
  direccion: string;
}

export interface CambiosUsuario {
  nombre?: string;
  telefono?: string;
  correo?: string | null;
  clase?: ClaseUsuario;
  rolId?: number;
  activo?: boolean;
}

@Injectable()
export class SeguridadRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarUsuarioPorTelefono(telefono: string, tx?: Transaccion): Promise<Usuario | null> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.findUnique({
        where: { empresaId_telefono: { empresaId: empresaExigida(), telefono } },
      });
    });
  }

  buscarUsuarioPorTelefonoEnEmpresaPublica(
    empresaId: number,
    telefono: string,
  ): Promise<Usuario | null> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, empresaId, function (tx) {
      return tx.usuario.findUnique({ where: { empresaId_telefono: { empresaId, telefono } } });
    });
  }

  buscarUsuarioPorId(id: number): Promise<UsuarioConRol | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findUnique({
        where: { id, empresaId: empresaExigida() },
        include: { rolAsignado: SELECCION_ROL_ASIGNADO },
      });
    });
  }

  async buscarUsuarioVigente(id: number, empresaId: number): Promise<UsuarioVigente | null> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<UsuarioVigente[]>`
      SELECT
        u.id,
        u.nombre,
        u.clase::text AS clase,
        u.empresa_id AS "empresaId",
        r.id AS "rolId",
        r.nombre AS "rolNombre",
        COALESCE(array_agg(rp.permiso) FILTER (WHERE rp.id IS NOT NULL), '{}') AS permisos,
        e.estado_operativo = 'suspendida' AS "empresaSuspendida",
        u.version_credencial AS "versionCredencial"
      FROM usuarios u
      JOIN empresas e ON e.id = u.empresa_id
      LEFT JOIN roles r ON r.id = u.rol_id AND r.empresa_id = u.empresa_id
      LEFT JOIN rol_permisos rp ON rp.rol_id = r.id AND rp.empresa_id = r.empresa_id
      WHERE u.id = ${id} AND u.empresa_id = ${empresaId} AND u.activo
      GROUP BY u.id, r.id, e.id`;
    });
    return filas[0] ?? null;
  }

  async buscarRolParaAsignar(tx: Transaccion, rolId: number): Promise<RolParaAsignar | null> {
    const filas = await tx.$queryRaw<RolParaAsignar[]>`
      SELECT id, nombre, clase::text AS clase
      FROM roles
      WHERE id = ${rolId} AND empresa_id = ${empresaExigida()}
      FOR SHARE`;
    return filas[0] ?? null;
  }

  async buscarRolCliente(tx: Transaccion, empresaId: number): Promise<RolParaAsignar | null> {
    const filas = await tx.$queryRaw<RolParaAsignar[]>`
      SELECT id, nombre, clase::text AS clase
      FROM roles
      WHERE empresa_id = ${empresaId} AND clase = 'cliente'
      FOR SHARE`;
    return filas[0] ?? null;
  }

  async bloquearUsuarioParaCambio(tx: Transaccion, id: number): Promise<UsuarioParaCambio | null> {
    const filas = await tx.$queryRaw<UsuarioParaCambio[]>`
      SELECT id, clase::text AS clase, rol_id AS "rolId", activo
      FROM usuarios
      WHERE id = ${id} AND empresa_id = ${empresaExigida()}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  buscarUsuarioPorCorreo(correo: string, tx?: Transaccion): Promise<Usuario | null> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.findUnique({
        where: { empresaId_correo: { empresaId: empresaExigida(), correo } },
      });
    });
  }

  buscarUsuarioPorCorreoEnEmpresaPublica(
    empresaId: number,
    correo: string,
  ): Promise<Usuario | null> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, empresaId, function (tx) {
      return tx.usuario.findUnique({ where: { empresaId_correo: { empresaId, correo } } });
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

  listarUsuarios(filtro: FiltroUsuarios): Promise<UsuarioConRol[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findMany({
        include: { rolAsignado: SELECCION_ROL_ASIGNADO },
        where: {
          empresaId: empresaExigida(),
          rolId: filtro.rolId,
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

  crearUsuario(tx: Transaccion, datos: DatosNuevoUsuario): Promise<UsuarioConRol> {
    return tx.usuario.create({
      data: { ...datos, empresaId: empresaExigida() },
      include: { rolAsignado: SELECCION_ROL_ASIGNADO },
    });
  }

  async crearClienteDeUsuario(tx: Transaccion, usuario: Usuario, direccion: string): Promise<void> {
    await tx.cliente.create({
      data: {
        empresaId: usuario.empresaId,
        usuarioId: usuario.id,
        nombre: usuario.nombre,
        telefono: usuario.telefono,
        direccion,
      },
    });
  }

  actualizarUsuario(id: number, cambios: CambiosUsuario, tx?: Transaccion): Promise<UsuarioConRol> {
    return this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.usuario.update({
        where: { id, empresaId: empresaExigida() },
        data: cambios,
        include: { rolAsignado: SELECCION_ROL_ASIGNADO },
      });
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
      return cliente.usuario.count({
        where: { empresaId, clase: ClaseUsuario.dueno, activo: true },
      });
    });
  }

  async contarDesarrolladoresActivos(tx?: Transaccion): Promise<number> {
    const filas = await this.prisma.conTransaccion(tx, function (cliente) {
      return cliente.$queryRaw<{ total: number }[]>`
        SELECT contar_desarrolladores_activos() AS total`;
    });
    return filas[0].total;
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

  enTransaccionDeRegistroPublico<T>(
    empresaId: number,
    operacion: (tx: Transaccion) => Promise<T>,
  ): Promise<T> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, empresaId, operacion);
  }

  crearUsuarioEnTransaccion(
    tx: Transaccion,
    empresaId: number,
    datos: DatosNuevoUsuario,
  ): Promise<Usuario> {
    return tx.usuario.create({ data: { ...datos, empresaId } });
  }

  async bloquearClienteSinUsuario(
    tx: Transaccion,
    empresaId: number,
    digitosTelefono: string,
  ): Promise<{ id: number } | null> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT c.id
      FROM clientes c
      WHERE c.empresa_id = ${empresaId}
        AND c.usuario_id IS NULL
        AND c.activo
        AND regexp_replace(c.telefono, '[^0-9]', '', 'g') = ${digitosTelefono}
      ORDER BY c.creado_en, c.id
      LIMIT 1
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async enlazarCliente(
    tx: Transaccion,
    empresaId: number,
    clienteId: number,
    usuarioId: number,
  ): Promise<void> {
    await tx.cliente.update({
      where: { empresaId_id: { empresaId, id: clienteId } },
      data: { usuarioId },
    });
  }

  async crearCliente(tx: Transaccion, empresaId: number, datos: DatosNuevoCliente): Promise<void> {
    await tx.cliente.create({ data: { ...datos, empresaId } });
  }
}
