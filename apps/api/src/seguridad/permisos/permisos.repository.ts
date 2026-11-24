import { Injectable } from '@nestjs/common';
import type {
  AccionPermisoUsuario,
  Prisma,
  Rol,
  TipoPermisoUsuario,
} from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../../prisma/prisma.service';

const OPCIONES_TRANSACCION = { maxWait: 10000, timeout: 15000 };

const SELECCION_PERMISOS_USUARIO = {
  id: true,
  rol: true,
  permisos: {
    select: {
      permiso: true,
      tipo: true,
      actualizadoEn: true,
      asignadoPor: { select: { id: true, nombre: true } },
    },
    orderBy: { permiso: 'asc' },
  },
} satisfies Prisma.UsuarioSelect;

export type UsuarioConAjustes = Prisma.UsuarioGetPayload<{
  select: typeof SELECCION_PERMISOS_USUARIO;
}>;

const SELECCION_HISTORIAL = {
  id: true,
  permiso: true,
  accion: true,
  fecha: true,
  usuario: { select: { id: true, nombre: true } },
  realizadoPor: { select: { id: true, nombre: true } },
} satisfies Prisma.UsuarioPermisoHistorialSelect;

export type EntradaHistorialConUsuarios = Prisma.UsuarioPermisoHistorialGetPayload<{
  select: typeof SELECCION_HISTORIAL;
}>;

export interface ConsultaHistorialPermisos {
  usuarioId: number;
  saltar: number;
  tomar: number;
}

export interface UsuarioBloqueado {
  id: number;
  rol: Rol;
  activo: boolean;
}

export interface DatosAjustePermiso {
  usuarioId: number;
  permiso: string;
  tipo: TipoPermisoUsuario;
  asignadoPorId: number;
}

export interface DatosAjusteLeido {
  permiso: string;
  tipo: TipoPermisoUsuario;
}

export interface DatosEntradaHistorial {
  usuarioId: number;
  permiso: string;
  accion: AccionPermisoUsuario;
  realizadoPorId: number;
}

@Injectable()
export class PermisosRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarUsuarioConAjustes(id: number, tx?: Transaccion): Promise<UsuarioConAjustes | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.usuario.findUnique({
        where: { id },
        select: SELECCION_PERMISOS_USUARIO,
      });
    });
  }

  async existeUsuario(id: number): Promise<boolean> {
    const usuario = await this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findUnique({ where: { id }, select: { id: true } });
    });
    return usuario !== null;
  }

  listarHistorial(
    consulta: ConsultaHistorialPermisos,
  ): Promise<[EntradaHistorialConUsuarios[], number]> {
    const where: Prisma.UsuarioPermisoHistorialWhereInput = { usuarioId: consulta.usuarioId };
    return this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.usuarioPermisoHistorial.findMany({
          where,
          select: SELECCION_HISTORIAL,
          orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        cliente.usuarioPermisoHistorial.count({ where }),
      ];
    });
  }

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion, OPCIONES_TRANSACCION);
  }

  async bloquearUsuario(tx: Transaccion, id: number): Promise<UsuarioBloqueado | null> {
    const filas = await tx.$queryRaw<UsuarioBloqueado[]>`
      SELECT id, rol::text AS rol, activo
      FROM usuarios
      WHERE id = ${id}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async buscarTipoAjuste(
    tx: Transaccion,
    usuarioId: number,
    permiso: string,
  ): Promise<TipoPermisoUsuario | null> {
    const ajuste = await tx.usuarioPermiso.findUnique({
      where: { usuarioId_permiso: { usuarioId, permiso } },
      select: { tipo: true },
    });
    return ajuste?.tipo ?? null;
  }

  async guardarAjuste(tx: Transaccion, datos: DatosAjustePermiso): Promise<void> {
    await tx.usuarioPermiso.upsert({
      where: { usuarioId_permiso: { usuarioId: datos.usuarioId, permiso: datos.permiso } },
      update: { tipo: datos.tipo, asignadoPorId: datos.asignadoPorId },
      create: datos,
    });
  }

  async eliminarAjuste(tx: Transaccion, usuarioId: number, permiso: string): Promise<void> {
    await tx.usuarioPermiso.deleteMany({ where: { usuarioId, permiso } });
  }

  async registrarHistorial(tx: Transaccion, datos: DatosEntradaHistorial): Promise<void> {
    await tx.usuarioPermisoHistorial.create({ data: datos });
  }

  async listarCodigosAjustes(tx: Transaccion, usuarioId: number): Promise<string[]> {
    const ajustes = await tx.usuarioPermiso.findMany({
      where: { usuarioId },
      select: { permiso: true },
      orderBy: { permiso: 'asc' },
    });
    return ajustes.map(function (ajuste) {
      return ajuste.permiso;
    });
  }

  async eliminarAjustes(tx: Transaccion, usuarioId: number): Promise<void> {
    await tx.usuarioPermiso.deleteMany({ where: { usuarioId } });
  }

  async registrarHistorialVarios(
    tx: Transaccion,
    entradas: DatosEntradaHistorial[],
  ): Promise<void> {
    await tx.usuarioPermisoHistorial.createMany({ data: entradas });
  }

  listarAjustes(tx: Transaccion, usuarioId: number): Promise<DatosAjusteLeido[]> {
    return tx.usuarioPermiso.findMany({
      where: { usuarioId },
      select: { permiso: true, tipo: true },
      orderBy: { permiso: 'asc' },
    });
  }

  async eliminarAjustesDe(tx: Transaccion, usuarioId: number, permisos: string[]): Promise<void> {
    await tx.usuarioPermiso.deleteMany({ where: { usuarioId, permiso: { in: permisos } } });
  }
}
