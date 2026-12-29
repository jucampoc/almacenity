import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { calcularPermisosDeRol, permisoAsignableAClase } from '@almacenity/tipos';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { PrismaClient, type Prisma } from './../src/generated/prisma/client';
import {
  asignacionPredeterminada,
  type AsignacionRol,
  type RolDeSemilla,
} from './../prisma/roles-predeterminados';

const MENSAJE_SIN_PROPIETARIO =
  'Las pruebas e2e necesitan DATABASE_URL_MIGRACIONES con el rol propietario de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
export const PREFIJO_ROL_DE_PRUEBA = 'Prueba usuario ';

let base: PrismaClient | null = null;
let extendido: PrismaClient | null = null;
let pool: pg.Pool | null = null;

function urlPropietario(): string {
  const url = process.env.DATABASE_URL_MIGRACIONES;
  if (!url) {
    throw new Error(MENSAJE_SIN_PROPIETARIO);
  }
  return url;
}

export type TipoAjustePrueba = 'concedido' | 'quitado';

export interface AjustePrueba {
  usuarioId: number;
  permiso: string;
  tipo: TipoAjustePrueba;
  asignadoPorId?: number;
  empresaId?: number;
}

export interface FiltroAjustesPrueba {
  usuario?: Prisma.UsuarioWhereInput;
  usuarioId?: number | { in: number[] };
  empresaId?: number;
  permiso?: unknown;
  asignadoPorId?: unknown;
  OR?: FiltroAjustesPrueba[];
}

function filtroDeUsuarios(filtro: FiltroAjustesPrueba): Prisma.UsuarioWhereInput {
  const partes: Prisma.UsuarioWhereInput[] = [];
  if (filtro.usuario) {
    partes.push(filtro.usuario);
  }
  if (filtro.usuarioId !== undefined) {
    partes.push({ id: filtro.usuarioId });
  }
  if (filtro.empresaId !== undefined) {
    partes.push({ empresaId: filtro.empresaId });
  }
  if (filtro.OR) {
    partes.push({ OR: filtro.OR.map(filtroDeUsuarios) });
  }
  return partes.length > 0 ? { AND: partes } : { id: { in: [] } };
}

function crearCliente(): PrismaClient {
  if (extendido) {
    return extendido;
  }
  const propietario = new PrismaClient({
    adapter: new PrismaPg({ connectionString: urlPropietario() }),
  });

  async function borrarAccesos(where?: Prisma.UsuarioWhereInput): Promise<void> {
    const cuentas = await propietario.usuario.findMany({ where, select: { id: true } });
    const usuarioId = {
      in: cuentas.map(function (cuenta) {
        return cuenta.id;
      }),
    };
    await propietario.sesionCuenta.deleteMany({ where: { usuarioId } });
    await propietario.aceptacionCuenta.deleteMany({ where: { usuarioId } });
  }

  base = propietario;
  extendido = propietario.$extends({
    query: {
      usuario: {
        async delete({ args, query }) {
          await borrarAccesos(args.where);
          return query(args);
        },
        async deleteMany({ args, query }) {
          await borrarAccesos(args.where);
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
  return extendido;
}

export type AsignacionDeRolPrueba = AsignacionRol & { empresaId: number };

export async function asignacionDeRol(
  rol: RolDeSemilla,
  empresaId: number = EMPRESA_INICIAL_ID,
): Promise<AsignacionDeRolPrueba> {
  return {
    empresaId,
    ...(await asignacionPredeterminada(clientePropietario(), empresaId, rol)),
  };
}

async function permisosActuales(prisma: PrismaClient, usuarioId: number) {
  const usuario = await prisma.usuario.findUniqueOrThrow({
    where: { id: usuarioId },
    select: {
      empresaId: true,
      clase: true,
      rolAsignado: { select: { rolOrigen: true, permisos: { select: { permiso: true } } } },
    },
  });
  return {
    empresaId: usuario.empresaId,
    clase: usuario.clase,
    rolOrigen: usuario.rolAsignado?.rolOrigen ?? null,
    permisos: calcularPermisosDeRol(
      usuario.clase,
      (usuario.rolAsignado?.permisos ?? []).map(function (fila) {
        return fila.permiso;
      }),
    ) as string[],
  };
}

async function rolDePrueba(
  prisma: PrismaClient,
  empresaId: number,
  usuarioId: number,
  rolOrigen: string | null,
  permisos: string[],
): Promise<number> {
  const nombre = `${PREFIJO_ROL_DE_PRUEBA}${usuarioId}`;
  const existente = await prisma.rolEmpresa.findFirst({
    where: { empresaId, nombre },
    select: { id: true },
  });
  const rolId =
    existente?.id ??
    (
      await prisma.rolEmpresa.create({
        data: { empresaId, nombre, clase: 'empleado', rolOrigen },
        select: { id: true },
      })
    ).id;
  await prisma.rolPermiso.deleteMany({ where: { rolId } });
  await prisma.rolPermiso.createMany({
    data: permisos.map(function (permiso) {
      return { empresaId, rolId, permiso };
    }),
  });
  return rolId;
}

async function cambiarRolSinCerrarSesiones(
  prisma: PrismaClient,
  usuarioId: number,
  data: Prisma.UsuarioUncheckedUpdateInput,
): Promise<void> {
  await prisma.$transaction(async function (tx) {
    await tx.$executeRawUnsafe(
      'ALTER TABLE "usuarios" DISABLE TRIGGER "usuarios_version_credencial"',
    );
    await tx.usuario.update({ where: { id: usuarioId }, data });
    await tx.$executeRawUnsafe(
      'ALTER TABLE "usuarios" ENABLE TRIGGER "usuarios_version_credencial"',
    );
  });
}

export async function ajustarPermisosDePrueba(args: {
  data: AjustePrueba | AjustePrueba[];
}): Promise<void> {
  const prisma = clientePropietario();
  const ajustes = Array.isArray(args.data) ? args.data : [args.data];
  const porUsuario = new Map<number, AjustePrueba[]>();
  for (const ajuste of ajustes) {
    porUsuario.set(ajuste.usuarioId, [...(porUsuario.get(ajuste.usuarioId) ?? []), ajuste]);
  }
  for (const [usuarioId, propios] of porUsuario) {
    const actual = await permisosActuales(prisma, usuarioId);
    if (actual.clase === 'desarrollador') {
      continue;
    }
    if (actual.clase === 'cliente') {
      throw new Error(
        `El ajuste de prueba del usuario ${usuarioId} no tiene equivalente en roles: el rol Cliente tiene permisos fijos.`,
      );
    }
    const permisos = new Set(actual.permisos);
    for (const ajuste of propios) {
      if (ajuste.tipo === 'quitado') {
        permisos.delete(ajuste.permiso);
      } else {
        permisos.add(ajuste.permiso);
      }
    }
    const rolId = await rolDePrueba(
      prisma,
      actual.empresaId,
      usuarioId,
      actual.rolOrigen,
      [...permisos].filter(function (permiso) {
        return permisoAsignableAClase(permiso, 'empleado');
      }),
    );
    await cambiarRolSinCerrarSesiones(prisma, usuarioId, { rolId, clase: 'empleado' });
  }
}

export async function quitarAjustesDePrueba(args: { where: FiltroAjustesPrueba }): Promise<void> {
  const prisma = clientePropietario();
  const usuarios = await prisma.usuario.findMany({
    where: {
      AND: [
        filtroDeUsuarios(args.where),
        { rolAsignado: { nombre: { startsWith: PREFIJO_ROL_DE_PRUEBA } } },
      ],
    },
    select: {
      id: true,
      empresaId: true,
      rolId: true,
      rolAsignado: { select: { rolOrigen: true } },
    },
  });
  for (const usuario of usuarios) {
    const origen = (usuario.rolAsignado?.rolOrigen ?? 'empacador') as RolDeSemilla;
    await cambiarRolSinCerrarSesiones(
      prisma,
      usuario.id,
      await asignacionPredeterminada(prisma, usuario.empresaId, origen),
    );
    await prisma.rolEmpresa.deleteMany({ where: { id: usuario.rolId as number } });
  }
}

export function usuarioDeEmpresaInicial(telefono: string): Prisma.UsuarioWhereUniqueInput {
  return { empresaId_telefono: { empresaId: EMPRESA_INICIAL_ID, telefono } };
}

export function clientePropietario(): PrismaClient {
  return crearCliente();
}

export function poolPropietario(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: urlPropietario() });
  return pool;
}

export async function cerrarPropietario(): Promise<void> {
  if (base) {
    await base.$disconnect();
    base = null;
    extendido = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}

const TRIGGER_HISTORIAL_PERMISOS = 'usuario_permisos_historial_solo_lectura';

export async function borrarHistorialPermisosDePrueba(
  where: Prisma.UsuarioPermisoHistorialWhereInput,
): Promise<void> {
  await clientePropietario().$transaction(async function (tx) {
    await tx.$executeRawUnsafe(
      `ALTER TABLE "usuario_permisos_historial" DISABLE TRIGGER "${TRIGGER_HISTORIAL_PERMISOS}"`,
    );
    await tx.usuarioPermisoHistorial.deleteMany({ where });
    await tx.$executeRawUnsafe(
      `ALTER TABLE "usuario_permisos_historial" ENABLE TRIGGER "${TRIGGER_HISTORIAL_PERMISOS}"`,
    );
  });
}
