import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client';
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

async function sembrarDatosEmpresa(
  tx: Prisma.TransactionClient,
  empresaId: number,
  cuentas: CuentaDemoSembrada[],
): Promise<void> {
  const ids = new Map<CuentaDemoSembrada['rol'], number>(
    cuentas.map(function ({ rol, id }) {
      return [rol, id];
    }),
  );
  const usuarios = {
    duenoId: ids.get('dueno') as number,
    encargadaId: ids.get('encargada') as number,
    empacadorId: ids.get('empacador') as number,
    distribuidorId: ids.get('distribuidor') as number,
  };
  for (const nombre of CATEGORIAS_BASE) {
    await tx.categoria.upsert({
      where: { empresaId_nombre: { empresaId, nombre } },
      update: {},
      create: { empresaId, nombre },
    });
  }
  for (const ubicacion of UBICACIONES_BASE) {
    await tx.cuarto.upsert({
      where: { empresaId_nombre: { empresaId, nombre: ubicacion.cuarto } },
      update: {},
      create: { empresaId, nombre: ubicacion.cuarto },
    });
    await tx.ubicacion.upsert({
      where: { empresaId_cuarto_caja: { empresaId, ...ubicacion } },
      update: {},
      create: { empresaId, ...ubicacion },
    });
  }
  await sembrarInventarioDemo(tx, usuarios.encargadaId, empresaId);
  await sembrarDemo(tx, usuarios, new Date(), empresaId);
  await sembrarCobrosDemo(tx, usuarios, empresaId);
  await sembrarDevolucionesDemo(tx, usuarios, empresaId, new Date());
}

const EMPRESAS_DEMO = [
  { nombre: 'Super Toys', identificador: 'supertoys' },
  { nombre: 'Casa Hogar', identificador: 'casahogar' },
] as const;

async function principal(): Promise<void> {
  const connectionString = exigirEntornoDeDesarrollo(process.env);
  const cuentas = await hashearCuentasDemo(leerContrasenasDemo(process.env));
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    for (const datos of EMPRESAS_DEMO) {
      const empresa = await prisma.empresa.upsert({
        where: { identificador: datos.identificador },
        update: { nombre: datos.nombre },
        create: { ...datos },
        select: { id: true, identificador: true },
      });
      const cuentasSembradas = await prisma.$transaction(async function (tx) {
        await tx.$executeRaw`SELECT set_config('app.empresa_id', ${String(empresa.id)}, true)`;
        return sembrarCuentasDemo(tx, empresa.id, cuentas);
      });
      await prisma.$transaction(
        async function (tx) {
          await tx.$executeRaw`SELECT set_config('app.empresa_id', ${String(empresa.id)}, true)`;
          await sembrarDatosEmpresa(tx, empresa.id, cuentasSembradas);
        },
        { timeout: 120_000 },
      );
      console.log(`Empresa ${datos.nombre} (${empresa.identificador}):`);
      console.table(
        cuentasSembradas.map(function ({ rol, nombreUsuario, creada }) {
          return {
            rol,
            acceso: `${nombreUsuario}@${empresa.identificador}`,
            resultado: creada ? 'creada' : 'ya existía, sin cambios',
          };
        }),
      );
    }
    console.log(
      'Empresas y datos de demostración listos. Las cuentas existentes y sus contraseñas no se modificaron.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

principal().catch(function (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
