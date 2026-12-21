import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import {
  exigirEntornoDeDesarrollo,
  hashearCuentasDemo,
  leerContrasenasDemo,
  sembrarCuentasDemo,
} from './cuentas-demo';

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
      console.log(`Empresa ${empresa.nombre} (${empresa.identificador}):`);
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
    console.log('Empresas demo listas. Las cuentas existentes y sus contraseñas no se modificaron.');
  } finally {
    await prisma.$disconnect();
  }
}

principal().catch(function (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
