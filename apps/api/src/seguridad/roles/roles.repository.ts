import { Injectable } from '@nestjs/common';
import type { AccionRol, ClaseUsuario, Prisma } from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import { PrismaService, type Transaccion } from '../../prisma/prisma.service';

const CLAVE_BLOQUEO_NOMBRES = 'roles.nombre';

const SELECCION_ROL = {
  id: true,
  nombre: true,
  clase: true,
  protegido: true,
  predeterminado: true,
  actualizadoEn: true,
  permisos: { select: { permiso: true } },
} satisfies Prisma.RolEmpresaSelect;

export type FilaRol = Prisma.RolEmpresaGetPayload<{ select: typeof SELECCION_ROL }>;

export interface ConteoUsuariosRol {
  rolId: number;
  activos: number;
  inactivos: number;
}

export interface RolBloqueado {
  id: number;
  nombre: string;
  clase: ClaseUsuario;
  protegido: boolean;
  actualizadoEn: Date;
}

export interface EntradaHistorialRol {
  rolId: number;
  nombreRol: string;
  accion: AccionRol;
  permiso?: string;
  realizadoPorId: number;
}

@Injectable()
export class RolesRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  listar(): Promise<[FilaRol[], ConteoUsuariosRol[]]> {
    return this.prisma.enEmpresa(async function (tx) {
      const empresaId = empresaExigida();
      const roles = await tx.rolEmpresa.findMany({
        where: { empresaId },
        select: SELECCION_ROL,
        orderBy: { id: 'asc' },
      });
      const conteos = await tx.$queryRaw<ConteoUsuariosRol[]>`
        SELECT rol_id AS "rolId",
          count(*) FILTER (WHERE activo)::int AS activos,
          count(*) FILTER (WHERE NOT activo)::int AS inactivos
        FROM usuarios
        WHERE empresa_id = ${empresaId} AND rol_id IS NOT NULL AND activada_en IS NOT NULL
        GROUP BY rol_id`;
      return [roles, conteos];
    });
  }

  buscar(tx: Transaccion, id: number): Promise<FilaRol | null> {
    return tx.rolEmpresa.findUnique({
      where: { id, empresaId: empresaExigida() },
      select: SELECCION_ROL,
    });
  }

  async contarUsuarios(tx: Transaccion, rolId: number): Promise<ConteoUsuariosRol> {
    const filas = await tx.$queryRaw<ConteoUsuariosRol[]>`
      SELECT ${rolId}::int AS "rolId",
        count(*) FILTER (WHERE activo)::int AS activos,
        count(*) FILTER (WHERE NOT activo)::int AS inactivos
      FROM usuarios
      WHERE empresa_id = ${empresaExigida()} AND rol_id = ${rolId} AND activada_en IS NOT NULL`;
    return filas[0];
  }

  async moverInvitaciones(tx: Transaccion, rolId: number): Promise<boolean> {
    const empresaId = empresaExigida();
    await tx.$executeRaw`
      UPDATE usuarios u SET rol_id = r.id, actualizado_en = now()
      FROM roles r
      WHERE u.empresa_id = ${empresaId} AND u.rol_id = ${rolId} AND u.activada_en IS NULL
        AND u.clase = 'empleado' AND r.empresa_id = u.empresa_id AND r.id <> ${rolId}
        AND r.predeterminado AND r.rol_origen = 'empleado' AND r.clase = 'empleado'
        AND NOT EXISTS (SELECT 1 FROM rol_permisos rp
          WHERE rp.empresa_id = r.empresa_id AND rp.rol_id = r.id
            AND rp.permiso = 'empleados.gestionar')`;
    const quedan = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM usuarios WHERE empresa_id = ${empresaId} AND rol_id = ${rolId} LIMIT 1`;
    return quedan.length === 0;
  }

  async bloquear(tx: Transaccion, id: number): Promise<RolBloqueado | null> {
    const filas = await tx.$queryRaw<RolBloqueado[]>`
      SELECT id, nombre, clase::text AS clase, protegido, actualizado_en AS "actualizadoEn"
      FROM roles
      WHERE id = ${id} AND empresa_id = ${empresaExigida()}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async bloquearNombres(tx: Transaccion): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${CLAVE_BLOQUEO_NOMBRES}::text, ${empresaExigida()}::bigint))`;
  }

  async existeNombre(tx: Transaccion, nombre: string, excluirId: number | null): Promise<boolean> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM roles
      WHERE empresa_id = ${empresaExigida()} AND lower(nombre) = lower(${nombre})
        AND id IS DISTINCT FROM ${excluirId}::int
      LIMIT 1`;
    return filas.length > 0;
  }

  async crear(tx: Transaccion, nombre: string): Promise<number> {
    const rol = await tx.rolEmpresa.create({
      data: { empresaId: empresaExigida(), nombre, clase: 'empleado' },
      select: { id: true },
    });
    return rol.id;
  }

  async actualizarNombre(tx: Transaccion, id: number, nombre: string): Promise<void> {
    await tx.rolEmpresa.update({
      where: { id, empresaId: empresaExigida() },
      data: { nombre },
    });
  }

  async tocar(tx: Transaccion, id: number): Promise<void> {
    await tx.rolEmpresa.update({
      where: { id, empresaId: empresaExigida() },
      data: { actualizadoEn: new Date() },
    });
  }

  async agregarPermisos(
    tx: Transaccion,
    rolId: number,
    permisos: string[],
    autorId: number,
  ): Promise<void> {
    if (permisos.length === 0) {
      return;
    }
    const empresaId = empresaExigida();
    await tx.rolPermiso.createMany({
      data: permisos.map(function (permiso) {
        return { empresaId, rolId, permiso, asignadoPorId: autorId };
      }),
    });
  }

  async quitarPermisos(tx: Transaccion, rolId: number, permisos: string[]): Promise<void> {
    if (permisos.length === 0) {
      return;
    }
    await tx.rolPermiso.deleteMany({
      where: { empresaId: empresaExigida(), rolId, permiso: { in: permisos } },
    });
  }

  async registrarHistorial(tx: Transaccion, entradas: EntradaHistorialRol[]): Promise<void> {
    if (entradas.length === 0) {
      return;
    }
    const empresaId = empresaExigida();
    await tx.rolHistorial.createMany({
      data: entradas.map(function (entrada) {
        return { empresaId, ...entrada };
      }),
    });
  }

  async eliminar(tx: Transaccion, id: number): Promise<void> {
    await tx.rolEmpresa.delete({ where: { id, empresaId: empresaExigida() } });
  }
}
