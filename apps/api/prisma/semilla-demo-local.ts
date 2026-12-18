import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { RolPredeterminado } from '@almacenity/tipos';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import {
  exigirEntornoDeDesarrollo,
  hashearCuentasDemo,
  leerContrasenasDemo,
  sembrarCuentasDemo,
  type CuentaDemoSembrada,
} from './cuentas-demo';
import { sembrarDemo } from './semilla-demo';
import { sembrarCobrosDemo } from './semilla-demo-cobros';
import { sembrarDevolucionesDemo } from './semilla-demo-devoluciones';
import { sembrarInventarioDemo } from './semilla-demo-inventario';

const CATEGORIAS_BASE = ['Aseo', 'Cocina', 'Hogar'];
const UBICACIONES_BASE = [
  { cuarto: 'Cuarto 1', caja: 'Caja 1' },
  { cuarto: 'Cuarto 1', caja: 'Caja 2' },
  { cuarto: 'Cuarto 2', caja: 'Caja 1' },
  { cuarto: 'Cuarto 2', caja: 'Caja 2' },
];
const TIEMPO_MAXIMO_MS = 120_000;

async function sembrarBase(tx: Prisma.TransactionClient): Promise<void> {
  const empresaId = EMPRESA_INICIAL_ID;
  for (const nombre of CATEGORIAS_BASE) {
    await tx.categoria.upsert({
      where: { empresaId_nombre: { empresaId, nombre } },
      update: {},
      create: { empresaId, nombre },
    });
  }
  for (const datos of UBICACIONES_BASE) {
    await tx.cuarto.upsert({
      where: { empresaId_nombre: { empresaId, nombre: datos.cuarto } },
      update: {},
      create: { empresaId, nombre: datos.cuarto },
    });
    await tx.ubicacion.upsert({
      where: { empresaId_cuarto_caja: { empresaId, ...datos } },
      update: {},
      create: { empresaId, ...datos },
    });
  }
}

async function sembrarDatos(
  tx: Prisma.TransactionClient,
  cuentas: CuentaDemoSembrada[],
): Promise<void> {
  const ids = new Map<RolPredeterminado, number>(
    cuentas.map(function ({ rol, id }) {
      return [rol, id];
    }),
  );
  const usuarios = {
    encargadaId: ids.get('encargada') as number,
    empacadorId: ids.get('empacador') as number,
    distribuidorId: ids.get('distribuidor') as number,
    duenoId: ids.get('dueno') as number,
  };
  await sembrarBase(tx);
  await sembrarInventarioDemo(tx, usuarios.encargadaId);
  await sembrarDemo(tx, usuarios, new Date());
  await sembrarDevolucionesDemo(tx, usuarios);
  await sembrarCobrosDemo(tx, usuarios);
}

async function enEmpresaInicial<T>(
  prisma: PrismaClient,
  operacion: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async function (tx) {
      await tx.$executeRaw`SELECT set_config('app.empresa_id', ${String(EMPRESA_INICIAL_ID)}, true)`;
      return operacion(tx);
    },
    { timeout: TIEMPO_MAXIMO_MS },
  );
}

async function principal(): Promise<void> {
  const connectionString = exigirEntornoDeDesarrollo(process.env);
  const cuentas = await hashearCuentasDemo(leerContrasenasDemo(process.env));
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const empresa = await prisma.empresa.findUniqueOrThrow({
      where: { id: EMPRESA_INICIAL_ID },
      select: { codigoEmpresa: true },
    });
    const sembradas = await enEmpresaInicial(prisma, function (tx) {
      return sembrarCuentasDemo(tx, EMPRESA_INICIAL_ID, cuentas);
    });
    console.table(
      sembradas.map(function ({ rol, correo, creada }) {
        return { rol, correo, resultado: creada ? 'creada' : 'ya existía, sin cambios' };
      }),
    );
    console.log(
      empresa.codigoEmpresa
        ? `Código de empresa para entrar: ${empresa.codigoEmpresa}`
        : 'La empresa no tiene código asignado: un operador de plataforma debe asignarlo antes de usar la entrada central.',
    );
    await enEmpresaInicial(prisma, function (tx) {
      return sembrarDatos(tx, sembradas);
    });
    console.log('Datos de demostración listos. Lo que ya existía no se modificó.');
  } finally {
    await prisma.$disconnect();
  }
}

principal().catch(function (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
