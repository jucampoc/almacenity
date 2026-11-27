import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { calcularPermisosEfectivos, permisoAsignableAClase } from '@almacenity/tipos';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { PrismaClient, type Rol } from './../src/generated/prisma/client';
import { asignacionPredeterminada } from './../prisma/roles-predeterminados';

const MENSAJE_SIN_PROPIETARIO =
  'Las pruebas e2e necesitan DATABASE_URL_MIGRACIONES con el rol propietario de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
export const PREFIJO_ROL_DE_PRUEBA = 'Prueba usuario ';

let base: PrismaClient | null = null;
let cliente: PrismaClient | null = null;
let pool: pg.Pool | null = null;

function urlPropietario(): string {
  const url = process.env.DATABASE_URL_MIGRACIONES;
  if (!url) {
    throw new Error(MENSAJE_SIN_PROPIETARIO);
  }
  return url;
}

type DatosUsuario = Record<string, unknown> & {
  rol?: Rol;
  empresaId?: number;
  clase?: unknown;
  rolId?: unknown;
};

async function completarRol(
  prisma: PrismaClient,
  datos: DatosUsuario | undefined,
  empresaId?: number,
) {
  if (
    !datos ||
    typeof datos.rol !== 'string' ||
    datos.clase !== undefined ||
    datos.rolId !== undefined
  ) {
    return;
  }
  Object.assign(
    datos,
    await asignacionPredeterminada(
      prisma,
      empresaId ?? datos.empresaId ?? EMPRESA_INICIAL_ID,
      datos.rol,
    ),
  );
}

async function empresaDeLosUsuarios(
  prisma: PrismaClient,
  where: Record<string, unknown> | undefined,
): Promise<number | undefined> {
  const usuarios = await prisma.usuario.findMany({ where, select: { empresaId: true } });
  const empresas = [
    ...new Set(
      usuarios.map(function (usuario) {
        return usuario.empresaId;
      }),
    ),
  ];
  if (empresas.length > 1) {
    throw new Error('Un cambio de rol de prueba no puede abarcar usuarios de varias empresas.');
  }
  return empresas[0];
}

async function materializarAjustes(prisma: PrismaClient, usuarioIds: number[]): Promise<void> {
  for (const usuarioId of [...new Set(usuarioIds)]) {
    const usuario = await prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { id: true, empresaId: true, rol: true, clase: true, rolId: true },
    });
    if (!usuario || usuario.clase === 'desarrollador') {
      continue;
    }
    const ajustes = await prisma.usuarioPermiso.findMany({
      where: { usuarioId },
      select: { permiso: true, tipo: true },
    });
    const efectivos = calcularPermisosEfectivos(usuario.rol, ajustes);
    const predeterminado = await asignacionPredeterminada(prisma, usuario.empresaId, usuario.rol);
    const delPredeterminado = await prisma.rolPermiso.findMany({
      where: { rolId: predeterminado.rolId as number },
      select: { permiso: true },
    });
    const iguales =
      delPredeterminado.length === efectivos.length &&
      delPredeterminado.every(function (fila) {
        return (efectivos as string[]).includes(fila.permiso);
      });
    let rolId = predeterminado.rolId as number;
    let clase = predeterminado.clase;
    if (!iguales) {
      if (usuario.rol === 'cliente') {
        throw new Error(
          `El ajuste de prueba del usuario ${usuarioId} no tiene equivalente en roles: el rol Cliente tiene permisos fijos.`,
        );
      }
      rolId = await rolDePrueba(
        prisma,
        usuario.empresaId,
        usuarioId,
        usuario.rol,
        efectivos.filter(function (permiso) {
          return permisoAsignableAClase(permiso, 'empleado');
        }),
      );
      clase = 'empleado';
    }
    if (usuario.rolId !== rolId || usuario.clase !== clase) {
      await prisma.usuario.update({ where: { id: usuarioId }, data: { rolId, clase } });
    }
  }
}

async function rolDePrueba(
  prisma: PrismaClient,
  empresaId: number,
  usuarioId: number,
  rol: Rol,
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
        data: { empresaId, nombre, clase: 'empleado', rolOrigen: rol },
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

async function usuariosEnRolesDePrueba(prisma: PrismaClient): Promise<number[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { rolAsignado: { nombre: { startsWith: PREFIJO_ROL_DE_PRUEBA } } },
    select: { id: true },
  });
  return usuarios.map(function (usuario) {
    return usuario.id;
  });
}

function idsDeAjustes(datos: unknown): number[] {
  const lista = Array.isArray(datos) ? datos : [datos];
  return lista
    .map(function (fila) {
      return (fila as { usuarioId?: unknown }).usuarioId;
    })
    .filter(function (id): id is number {
      return typeof id === 'number';
    });
}

function crearCliente(): PrismaClient {
  base ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: urlPropietario() }) });
  const prisma = base;
  return prisma.$extends({
    query: {
      usuario: {
        async create({ args, query }) {
          await completarRol(prisma, args.data);
          return query(args);
        },
        async createMany({ args, query }) {
          for (const datos of Array.isArray(args.data) ? args.data : [args.data]) {
            await completarRol(prisma, datos);
          }
          return query(args);
        },
        async upsert({ args, query }) {
          await completarRol(prisma, args.create);
          if ((args.update as DatosUsuario).rol !== undefined) {
            await completarRol(
              prisma,
              args.update as DatosUsuario,
              await empresaDeLosUsuarios(prisma, args.where),
            );
          }
          return query(args);
        },
        async update({ args, query }) {
          if ((args.data as DatosUsuario).rol !== undefined) {
            await completarRol(
              prisma,
              args.data as DatosUsuario,
              await empresaDeLosUsuarios(prisma, args.where),
            );
          }
          return query(args);
        },
        async updateMany({ args, query }) {
          if ((args.data as DatosUsuario).rol !== undefined) {
            await completarRol(
              prisma,
              args.data as DatosUsuario,
              await empresaDeLosUsuarios(prisma, args.where),
            );
          }
          return query(args);
        },
      },
      usuarioPermiso: {
        async create({ args, query }) {
          const resultado = await query(args);
          await materializarAjustes(prisma, idsDeAjustes(args.data));
          return resultado;
        },
        async createMany({ args, query }) {
          const resultado = await query(args);
          await materializarAjustes(prisma, idsDeAjustes(args.data));
          return resultado;
        },
        async upsert({ args, query }) {
          const resultado = await query(args);
          await materializarAjustes(prisma, idsDeAjustes(args.create));
          return resultado;
        },
        async update({ args, query }) {
          const resultado = await query(args);
          await materializarAjustes(prisma, [(resultado as { usuarioId: number }).usuarioId]);
          return resultado;
        },
        async delete({ args, query }) {
          const resultado = await query(args);
          await materializarAjustes(prisma, [(resultado as { usuarioId: number }).usuarioId]);
          return resultado;
        },
        async deleteMany({ args, query }) {
          const resultado = await query(args);
          await materializarAjustes(prisma, await usuariosEnRolesDePrueba(prisma));
          return resultado;
        },
      },
    },
  }) as unknown as PrismaClient;
}

export function clientePropietario(): PrismaClient {
  cliente ??= crearCliente();
  return cliente;
}

export function poolPropietario(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: urlPropietario() });
  return pool;
}

export async function cerrarPropietario(): Promise<void> {
  if (base) {
    await base.$disconnect();
    base = null;
    cliente = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}
